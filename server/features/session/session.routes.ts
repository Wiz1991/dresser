// Who is calling. Signing in itself is done by Better Auth (modules/session/auth.ts); here a request gets its user, tablets are let in, and the owner keeps the list of addresses.

import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import type { AppContext, FeatureModule, Req } from '../../context.ts';
import { getCurrentUserId, OWNER, runAsUser } from '../../current-user.ts';
import { readSentChange, runWithSentChange } from '../../database/sent-change.ts';
import { createId } from '../../database/store/id.ts';
import { ALSO_TABLETS } from '../../http/route-options.ts';
import { hasAccess } from './access.ts';
import { getOwnerEmail } from './addresses.ts';
import { getRequiredScopes, hasGoogle } from './google.ts';
import { getRefusalReason } from './home-network.ts';
import { addLocalRoutes } from './local.routes.ts';
import { CODE_MINUTES } from './pairing-codes.ts';
import { getHeaders, getOrigin, getSessionCookies, isHttps } from './request.ts';
import { getSignInWay } from './sign-in-way.ts';
import { WALL_COOKIE } from './tablets.ts';

export const sessionRoutes: FeatureModule = context => {
  context.app.decorateRequest('role', null);
  context.app.decorateRequest('me', null);
  context.app.decorateRequest('change', undefined);
  checkEveryRequest(context);
  runRequestsAsTheirUser(context);
  addSignInRoutes(context);
  addLocalRoutes(context);
  addGoogleRoutes(context);
  addTabletRoutes(context);
};

/* ---------- what a request says about itself ---------- */
const isReading = (request: Req) => ['GET', 'HEAD'].includes(request.method);

/* ---------- who it is, and whether they may ---------- */
function checkEveryRequest(context: AppContext) {
  context.app.addHook('onRequest', async request => {
    // Judged by the route that will answer, never by the address as typed: "/%61pi/state" reaches the same route as "/api/state". Only the app's own files and addresses without a route are let through.
    const route = request.routeOptions.url;
    const isAppFile = !route || route === '/*';
    if (isAppFile && !/^\/(api|media)\//.test(request.url)) {
      return;
    }
    if (getSignInWay() === 'none' && !STAYS_OPEN.has(route ?? '')) {
      refuseFromOutside(request);
    }
    if (request.routeOptions.config.byKey) {
      identifyByKey(context, request);
    } else {
      await identify(context, request);
    }
    refuseWhatIsNotAllowed(request);
    request.change = isReading(request) ? undefined : readSentChange(request.headers);
  });
}

/** These answer from anywhere: whether the server runs, and why it does not open here. */
const STAYS_OPEN = new Set(['/healthz', '/api/session']);

function refuseFromOutside(request: Req) {
  const reason = getRefusalReason(request);
  if (reason) {
    throw new AppError(403, 'not_at_home', reason);
  }
}

/** Finds out who is asking, from the cookies alone. */
async function identify({ auth, people }: AppContext, request: Req) {
  const hasSession = /(?:^|;)\s*dresser\.session_token=/.test(request.headers.cookie ?? '');
  const signedIn = hasSession ? await auth.api.getSession({ headers: getHeaders(request) }) : null;
  // the list is looked at with every request: somebody who was taken off it is out, whatever else is still valid
  if (signedIn && hasAccess(people.db, signedIn.user)) {
    request.me = signedIn.user.id;
    request.role = 'owner';
    return;
  }
  const wall = people.tablets.getTablet(request.raw);
  if (wall) {
    request.me = wall.userId;
    request.role = 'tablet';
    request.wall = wall.hash;
  }
}

/** Finds out who is asking from the key in the address. Cookies do not count here, so another website gains nothing by calling it. */
function identifyByKey({ people }: AppContext, request: Req) {
  const { key } = request.params as { key: string };
  const userId = people.shareKeys.getOwner(key);
  if (!userId) {
    throw new AppError(
      401,
      'no_key',
      'This address no longer works. Set up sharing again in Komoda.',
    );
  }
  request.me = userId;
  request.role = 'owner';
}

function refuseWhatIsNotAllowed(request: Req) {
  const { config } = request.routeOptions;
  if (config.byKey) {
    return;
  }
  if (!isReading(request) && request.headers['x-dresser'] !== '1') {
    throw new AppError(403, 'bad_origin', 'That request did not come from this app.');
  }
  if (config.open) {
    return;
  }
  if (!request.me) {
    throw new AppError(401, 'signed_out', 'Please sign in.');
  }
  if (request.role === 'tablet' && !config.tablet) {
    throw new AppError(403, 'owner_only', 'Do that on your phone or laptop.');
  }
  // a page that was opened by somebody else must not write here. It can only be refused by this, never let in
  const pageOf = request.headers['x-dresser-who'];
  if (pageOf && pageOf !== request.me && !isReading(request)) {
    throw new AppError(409, 'other_person', 'Somebody else is signed in here now.');
  }
}

/** From here on everything runs for that user. Reading a body leaves the context, so it is entered again after it. */
function runRequestsAsTheirUser({ app }: AppContext) {
  for (const hook of ['onRequest', 'preValidation', 'preHandler'] as const) {
    app.addHook(hook as 'onRequest', (request, _reply, done) => {
      if (request.me) {
        runAsUser(request.me, () => runWithSentChange(request.change, done));
      } else {
        done();
      }
    });
  }
}

/* ---------- signing in and out ---------- */
function addSignInRoutes({ app, auth, people, log }: AppContext) {
  // Better Auth answers everything under /api/auth
  app.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    config: { open: true, rateLimit: { max: 60, timeWindow: '5 minutes' } },
    handler: async (request, reply) => {
      const answer = await auth.handler(forBetterAuth(request));
      if (answer.status >= 400) {
        const path = request.url.split('?')[0];
        log.warn({ ip: request.ip, status: answer.status, path }, 'sign-in');
      }
      return passOn(answer, request, reply);
    },
  });
  app.get('/api/session', { config: { open: true } }, async request => ({
    role: request.role,
    google: hasGoogle(),
    owner: !!getOwnerEmail(),
    ...localSession(people, request),
    ...(request.me && { who: request.me }),
  }));
  app.post('/api/logout', { config: { open: true } }, async (request, reply) => {
    if (request.role === 'tablet') {
      people.tablets.signOut(request.wall!);
      reply.clearCookie(WALL_COOKIE, { path: '/' });
      return { ok: true };
    }
    const signedOut = await auth.api
      .signOut({ headers: getHeaders(request), returnHeaders: true })
      .catch(() => null);
    if (signedOut) {
      reply.header('set-cookie', signedOut.headers.getSetCookie());
    }
    return { ok: true };
  });
}

/** What the first screen needs on a server that does not use Google. */
function localSession(people: AppContext['people'], request: Req) {
  const way = getSignInWay();
  if (way === 'google') {
    return {};
  }
  if (way === 'password') {
    const { local } = people;
    return { way, isNew: local.isNew(), hasPassword: local.hasPassword(OWNER) };
  }
  const refused = getRefusalReason(request);
  if (refused) {
    // also when the cookie of an earlier visit came along
    return { way, refused, role: null };
  }
  const profiles = people.local.getAll().map(({ id }) => ({ id, name: people.getShortName(id) }));
  return { way, profiles };
}

/** The same request in the form Better Auth reads. */
function forBetterAuth(request: Req): Request {
  const headers = getHeaders(request);
  headers.delete('content-length');
  const { method } = request;
  if (method !== 'POST') {
    return new Request(getOrigin(request) + request.url, { method, headers });
  }
  headers.set('content-type', 'application/json');
  const body = JSON.stringify(request.body ?? {});
  return new Request(getOrigin(request) + request.url, { method, headers, body });
}

/** Sends what Better Auth answered. */
function passOn(answer: Response, request: Req, reply: FastifyReply) {
  answer.headers.forEach((value, name) => {
    if (name !== 'set-cookie') {
      reply.header(name, value);
    }
  });
  const cookies = getSessionCookies(request, answer.headers);
  if (cookies.length) {
    reply.header('set-cookie', cookies);
  }
  reply.code(answer.status);
  return answer.body ? reply.send(Readable.fromWeb(answer.body as ReadableStream)) : reply.send();
}

/* ---------- order emails and the calendar: one press, then Google's own page ---------- */
function addGoogleRoutes({ app, auth, store }: AppContext) {
  app.post('/api/google/:part', async (request, reply) => {
    const { part } = z.object({ part: z.enum(['mail', 'calendar']) }).parse(request.params);
    if (!hasGoogle()) {
      throw new AppError(409, 'no_google', 'Google is not set up on this server');
    }
    const headers = getHeaders(request);
    headers.delete('content-length');
    headers.set('content-type', 'application/json');
    const body = JSON.stringify({
      provider: 'google',
      scopes: getRequiredScopes(store.db, part),
      callbackURL: '/#you-connections',
      errorCallbackURL: '/#you-connections',
      additionalParams: {
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'false',
      },
    });
    const answer = await auth.handler(
      new Request(`${getOrigin(request)}/api/auth/link-social`, { method: 'POST', headers, body }),
    );
    const link = (await answer.json().catch(() => null)) as { url?: string } | null;
    if (!answer.ok || !link?.url) {
      throw new AppError(502, 'google', 'Google did not answer. Try again.');
    }
    reply.header('set-cookie', getSessionCookies(request, answer.headers));
    return { data: { url: link.url } };
  });
}

/* ---------- tablets: a person shows a six-digit code, the tablet types it in ---------- */
function addTabletRoutes(context: AppContext) {
  const { app, store, people } = context;
  const { tablets, codes } = people;

  app.post('/api/tablets/code', async () => ({
    code: codes.create(getCurrentUserId()),
    minutes: CODE_MINUTES,
  }));
  const fewTries = { config: { open: true, rateLimit: { max: 10, timeWindow: '5 minutes' } } };
  app.post('/api/tablets/pair', fewTries, async (request, reply) => {
    const { code, name } = z
      .object({ code: z.string().trim(), name: z.string().trim().max(40).optional() })
      .parse(request.body);
    pairTablet(context, request, reply, codes.claim(code), name);
    return { ok: true };
  });
  app.patch<{ Params: { id: string } }>('/api/tablets/:id', async request => {
    const { name } = z.object({ name: z.string().trim().min(1).max(40) }).parse(request.body);
    const tablet = store.getOrFail('tablet', request.params.id);
    return store.change(() => store.save('tablet', { ...tablet, name }));
  });
  app.delete<{ Params: { id: string } }>('/api/tablets/:id', async request => {
    const hashes = tablets.getHashes(getCurrentUserId(), request.params.id);
    for (const hash of hashes) {
      tablets.removePerson(hash, getCurrentUserId());
    }
    tablets.reloadTablets(hashes);
    return store.change(() => store.delete('tablet', request.params.id));
  });
  /** Whose wall this tablet shows from now on. */
  app.post('/api/wall', ALSO_TABLETS, async request => {
    const { person } = z.object({ person: z.string().max(60) }).parse(request.body);
    if (!request.wall) {
      throw new AppError(400, 'not_tablet', 'Only a paired tablet can do that.');
    }
    tablets.show(request.wall, person);
    return { ok: true };
  });
}

/** Puts a person on the tablet that sent the request. One that is already paired goes on showing the others too. */
function pairTablet(
  { store, people: { tablets } }: AppContext,
  request: Req,
  reply: FastifyReply,
  userId: string,
  name?: string,
) {
  const paired = tablets.getTablet(request.raw);
  const onTablet = paired ? tablets.getPeople(paired.hash) : [];
  const before = onTablet.find(person => person.userId === userId);
  const nameSoFar = onTablet
    .map(person => runAsUser(person.userId, () => store.get('tablet', person.tablet)?.name))
    .find(Boolean);
  const tablet = runAsUser(userId, () => {
    const known = before && store.get('tablet', before.tablet);
    const saved = {
      ...(known ?? { id: createId('t'), created: Date.now() }),
      name: name || nameSoFar || 'Tablet',
      seen: Date.now(),
    };
    store.change(() => store.save('tablet', saved));
    return saved;
  });
  if (paired) {
    tablets.addPerson(paired.hash, userId, tablet.id);
    tablets.reloadTablets([paired.hash]);
    return;
  }
  const { token, maxAge } = tablets.addTablet(userId, tablet.id);
  reply.setCookie(WALL_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'strict',
    secure: isHttps(request),
    maxAge,
  });
}
