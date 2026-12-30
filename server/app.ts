import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { finished } from 'node:stream/promises';
import compress from '@fastify/compress';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import statics from '@fastify/static';
import Fastify, { type FastifyError, type FastifyReply, type FastifyRequest } from 'fastify';
import pLimit from 'p-limit';
import { ZodError, type z } from 'zod';
import { AppError } from '../domain/app-error.ts';
import { followZones } from '../domain/time.ts';
import { addAnalyticsRoutes } from './analytics/analytics.routes.ts';
import { Analytics } from './analytics/analytics.ts';
import { addRequestEvents } from './analytics/request-events.ts';
import type { AppContext, FeatureModule } from './context.ts';
import { findCurrentUserId, PerUser, runAsUser } from './current-user.ts';
import { DATA, openDb } from './database/db.ts';
import { getAuthSecret, Secrets } from './database/secrets.ts';
import { Store } from './database/store/store.ts';
import { MODULES } from './features/index.ts';
import { makeAuth } from './features/session/auth.ts';
import { deleteAgain } from './features/session/delete-again.ts';
import { People } from './features/session/people.ts';
import { sessionRoutes } from './features/session/session.routes.ts';
import { getNetwork } from './http/network-address.ts';
import { createTooBigError, MEGABYTE } from './http/upload.ts';
import { Jobs } from './jobs/jobs.ts';
import { getWebDir } from './paths.ts';
import { checkServerSettings } from './server-settings.ts';
import { isDiskFull } from './storage/disk-full.ts';
import { Media } from './storage/media.ts';
import { openFiles } from './storage/move-to-bucket.ts';
import type { StorageUnavailable } from './storage/storage.ts';

const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const PERMISSIONS = 'camera=(), screen-wake-lock=(self), geolocation=(self), microphone=(self)';
const UPLOAD_LIMIT = 30 * MEGABYTE;

interface BuildOptions {
  db?: string;
  dir?: string;
  quiet?: boolean;
  modules?: FeatureModule[];
}

export async function buildApp(options: BuildOptions = {}): Promise<AppContext> {
  checkServerSettings();

  const app = Fastify({
    logger: options.quiet
      ? { level: 'silent' }
      : {
          level: process.env.LOG_LEVEL ?? 'info',
          redact: ['req.headers.cookie', 'req.headers.authorization'],
        },
    trustProxy: getTrustedProxies(process.env.TRUST_PROXY),
    bodyLimit: 2 * MEGABYTE,
  });

  const context = await makeParts(app, options);

  app.addHook('onRoute', route => {
    route.logLevel ||= 'warn';
  });

  await addPlugins(app);
  app.addHook('onSend', async (request, reply) => addSecurityHeaders(request, reply));
  app.setErrorHandler(answerError);
  await sessionRoutes(context);
  addRequestEvents(context);
  await addAnalyticsRoutes(context);

  for (const start of options.modules ?? Object.values(MODULES)) {
    await start(context);
  }

  await serveWebApp(app);
  await deleteAgain(context).catch(error => app.log.error(error));

  app.addHook('onClose', async () => {
    await context.jobs.stop();
    await context.analytics.stop();
    context.store.db.$client.close();
  });

  return context;
}

function getTrustedProxies(setting = ''): string | false {
  if (/^(|0|false|no)$/i.test(setting.trim())) {
    return false;
  }
  if (/^(1|true|yes)$/i.test(setting.trim())) {
    return 'loopback, linklocal, uniquelocal';
  }

  return setting;
}

async function makeParts(app: AppContext['app'], options: BuildOptions): Promise<AppContext> {
  const dir = options.dir ?? DATA;
  const store = new Store(openDb(options.db ?? join(dir, 'dresser.db')));
  followZones(() => (findCurrentUserId() ? store.getZones() : []));
  const media = new Media(store, await openFiles(dir));
  const analytics = new Analytics(store, app.log);
  const jobs = new Jobs(store, app.log, analytics);
  const secrets = new Secrets(store, dir);
  const people = new People(store.db, store);

  const auth = makeAuth({
    db: store.db,
    secret: getAuthSecret(dir),
    people,
    warn: text => app.log.warn(text),
    onGranted: (userId, part) =>
      runAsUser(userId, () => {
        app.server.emit('dresser:google', part);
      }),
  });

  return { app, store, jobs, media, secrets, dir, log: app.log, people, auth, analytics };
}

async function addPlugins(app: AppContext['app']) {
  await app.register(cookie);
  await app.register(compress, { threshold: 1024 });

  await app.register(rateLimit, {
    global: true,
    max: 600,
    timeWindow: '1 minute',
    allowList: request => request.method === 'GET' && !isApi(request),
    keyGenerator: request => `${request.me ?? ''} ${getNetwork(request.ip)}`,
  });

  await app.register(multipart, { limits: { fileSize: UPLOAD_LIMIT, files: 12, fields: 20 } });
  limitUploadsAtOnce(app);
}

const UPLOADS_AT_ONCE = 3;

function limitUploadsAtOnce(app: AppContext['app']) {
  const uploads = new PerUser(() => pLimit(UPLOADS_AT_ONCE));

  app.addHook('preHandler', async (request, reply) => {
    if (!request.me || !request.isMultipart()) {
      return;
    }

    const isDone = finished(reply.raw).catch(() => {});

    await new Promise<void>(start => {
      void uploads.value(() => {
        start();
        return isDone;
      });
    });
  });
}

const isApi = (request: FastifyRequest) =>
  [request.routeOptions.url, request.url].some(url => url?.startsWith('/api/'));

function addSecurityHeaders(request: FastifyRequest, reply: FastifyReply) {
  reply
    .header('x-content-type-options', 'nosniff')
    .header('referrer-policy', 'no-referrer')
    .header('content-security-policy', CSP)
    .header('cross-origin-resource-policy', 'same-origin')
    .header('permissions-policy', PERMISSIONS);

  if (request.protocol === 'https') {
    reply.header('strict-transport-security', 'max-age=31536000');
  }
  if (isApi(request)) {
    reply.header('cache-control', 'no-store');
  }
}

const isForPeople = (error: Error & { code?: string }): error is AppError | StorageUnavailable =>
  error instanceof AppError || error.code === 'storage';

const FROM_ZOD = /^(Invalid |Too (big|small): |Unrecognized key)/;

function describeIssue(issue?: z.core.$ZodIssue) {
  if (issue && !FROM_ZOD.test(issue.message)) {
    return issue.message;
  }

  if (issue?.code === 'too_big') {
    const most = `The maximum is ${issue.maximum}`;

    if (issue.origin === 'string') {
      return `Too long. ${most} characters.`;
    }

    return `Too ${issue.origin === 'array' ? 'many' : 'much'}. ${most}.`;
  }

  if (issue?.code === 'too_small' && issue.origin === 'number') {
    return `Too low. The minimum is ${issue.minimum}.`;
  }

  return 'Something you entered isn’t valid. Check it and try again.';
}

function answerError(
  error: FastifyError | ZodError | AppError | StorageUnavailable,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  if (isForPeople(error)) {
    return reply.code(error.status).send({ error: error.message, code: error.code });
  }

  if (error instanceof ZodError) {
    const issue = error.issues[0];

    return reply.code(400).send({
      error: describeIssue(issue),
      code: 'invalid',
      field: issue?.path.join('.'),
    });
  }

  if (error.statusCode === 429) {
    return reply
      .code(429)
      .send({ error: 'Too many tries. Wait a few minutes.', code: 'slow_down' });
  }

  if (error.statusCode === 413 || error.code === 'FST_REQ_FILE_TOO_LARGE') {
    const { message, code } = createTooBigError(UPLOAD_LIMIT);
    return reply.code(413).send({ error: message, code });
  }

  if (error.statusCode && error.statusCode < 500) {
    return reply.code(error.statusCode).send({
      error: 'The server didn’t understand this. Reload the page and try again.',
      code: 'invalid',
    });
  }

  request.log.error(error);

  if (isDiskFull(error)) {
    return reply.code(507).send({
      error: 'The server’s disk is full. Nothing was saved. Free some space and try again.',
      code: 'no_space',
    });
  }

  return reply.code(500).send({
    error: 'Something went wrong on the server. Details are in the server log.',
    code: 'server',
  });
}

async function serveWebApp(app: AppContext['app']) {
  const root = getWebDir();

  if (existsSync(root)) {
    await app.register(statics, {
      root,
      wildcard: true,
      setHeaders: (reply, path) => {
        const isHashed = path.includes('/assets/');

        reply.header(
          'cache-control',
          isHashed ? 'public, max-age=31536000, immutable' : 'no-cache',
        );
      },
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const isScreen = request.method === 'GET' && !/^\/(api|media|assets)\//.test(request.url);

    return isScreen && existsSync(root)
      ? reply.sendFile('index.html')
      : reply.code(404).send({ error: 'Not found.', code: 'not_found' });
  });
}
