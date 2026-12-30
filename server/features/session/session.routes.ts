import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../../domain/app-error.ts';
import { getAnalyticsAccess } from '../../analytics/analytics-access.ts';
import type { AppContext, FeatureModule, Req } from '../../context.ts';
import { getCurrentUserId, OWNER, runAsUser } from '../../current-user.ts';
import { readSentChange, runWithSentChange } from '../../database/sent-change.ts';
import { createId } from '../../database/store/id.ts';
import { ALSO_TABLETS } from '../../http/route-options.ts';
import { getLegalPages, isSignUpOpen } from '../../server-settings.ts';
import { isDiskFull } from '../../storage/disk-full.ts';
import { hasAccess } from './access.ts';
import { getOwnerEmail } from './addresses.ts';
import { addBodyConsentRoutes } from './body-consent.ts';
import { getBotCheck } from './bot-check.ts';
import { addDeleteRoutes } from './delete-person.routes.ts';
import { addEmailRoutes } from './email.routes.ts';
import { getRequiredScopes, hasGoogle, isOffered } from './google.ts';
import { getRefusalReason } from './home-network.ts';
import { addLocalRoutes } from './local.routes.ts';
import { CODE_MINUTES } from './pairing-codes.ts';
import { getHeaders, getOrigin, getSessionCookies, isHttps } from './request.ts';
import { getSignInWay, hasEmailSignIn } from './sign-in-way.ts';
import { addSignUpRoutes } from './sign-up.routes.ts';
import { mustAgree } from './sign-up.ts';
import { readTabletToken, WALL_COOKIE, WALL_COOKIE_AGE } from './tablets.ts';

export const sessionRoutes: FeatureModule = context => {
  context.app.decorateRequest('role', null);
  context.app.decorateRequest('me', null);
  context.app.decorateRequest('change', undefined);
  checkEveryRequest(context);
  runRequestsAsTheirUser(context);
  addSignInRoutes(context);
  addLocalRoutes(context);
  addEmailRoutes(context);
  addDeleteRoutes(context);
  addSignUpRoutes(context);
  addBodyConsentRoutes(context);
  addGoogleRoutes(context);
  addTabletRoutes(context);
};

const isReading = (request: Req) => ['GET', 'HEAD'].includes(request.method);

function checkEveryRequest(context: AppContext) {
  context.app.addHook('onRequest', async (request, reply) => {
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
    refuseBeforeAgreeing(context, request);

    if (request.wall && route === '/api/state') {
      setTabletCookie(request, reply, readTabletToken(request.raw)!);
    }

    request.change = isReading(request) ? undefined : readSentChange(request.headers);
  });
}

const STAYS_OPEN = new Set(['/healthz', '/api/session']);

function refuseFromOutside(request: Req) {
  const reason = getRefusalReason(request);
  if (reason) {
    throw new AppError(403, 'not_at_home', reason);
  }
}

async function getSession(auth: AppContext['auth'], headers: Headers) {
  try {
    return await auth.api.getSession({ headers });
  } catch (error) {
    if (!isDiskFull(error)) {
      throw error;
    }

    return auth.api.getSession({ headers, query: { disableRefresh: true } });
  }
}

async function identify({ auth, people }: AppContext, request: Req) {
  const hasSession = /(?:^|;)\s*dresser\.session_token=/.test(request.headers.cookie ?? '');
  const signedIn = hasSession ? await getSession(auth, getHeaders(request)) : null;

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
  if (!isReading(request) && !config.fromBeacon && request.headers['x-dresser'] !== '1') {
    throw new AppError(403, 'bad_origin', 'This request didn’t come from Komoda.');
  }
  if (config.open) {
    return;
  }
  if (!request.me) {
    throw new AppError(401, 'signed_out', 'Sign in first.');
  }
  if (request.role === 'tablet' && !config.tablet) {
    throw new AppError(403, 'owner_only', 'This only works on your phone or laptop.');
  }

  const pageOf = request.headers['x-dresser-who'];
  if (pageOf && pageOf !== request.me && !isReading(request)) {
    throw new AppError(409, 'other_person', 'Somebody else is now signed in on this device.');
  }
}

function refuseBeforeAgreeing({ people }: AppContext, request: Req) {
  const { open, byKey, beforeAgreeing } = request.routeOptions.config;
  if (open || byKey || beforeAgreeing || request.role !== 'owner') {
    return;
  }

  if (mustAgree(people.db, request.me!)) {
    throw new AppError(403, 'must_agree', 'Agree to the terms first.');
  }
}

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

const SIGN_IN_ADDRESSES = new Set([
  'POST /api/auth/sign-in/social',
  'GET /api/auth/callback/google',
  'GET /api/auth/magic-link/verify',
  'GET /api/auth/error',
]);

function addSignInRoutes({ app, auth, people, log }: AppContext) {
  app.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    config: { open: true, rateLimit: { max: 60, timeWindow: '5 minutes' } },
    handler: async (request, reply) => {
      if (!SIGN_IN_ADDRESSES.has(`${request.method} ${request.url.split('?')[0]}`)) {
        throw new AppError(404, 'not_found', 'Not found.');
      }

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
    legal: getLegalPages(),
    ...(isSignUpOpen() && { canSignUp: true }),
    ...(hasEmailSignIn() && { email: true, botCheck: getBotCheck()?.siteKey }),
    ...(request.role === 'owner' && mustAgree(people.db, request.me!) && { mustAgree: true }),
    ...getLocalSession(people, request),
    ...(request.me && { who: request.me, analytics: getAnalyticsAccess()?.key }),
  }));

  app.post('/api/logout', { config: { open: true } }, async (request, reply) => {
    if (request.role === 'tablet') {
      people.tablets.leave(request.wall!);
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

function getLocalSession(people: AppContext['people'], request: Req) {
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
    return { way, refused, role: null };
  }

  const ids = people.local.getAll().map(({ id }) => id);
  const names = people.getDistinctNames(ids);
  const profiles = ids.map((id, index) => ({ id, name: names[index] }));
  return { way, profiles };
}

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

function addGoogleRoutes({ app, auth, store }: AppContext) {
  app.post('/api/google/:part', async (request, reply) => {
    const { part } = z.object({ part: z.enum(['mail', 'calendar']) }).parse(request.params);

    if (!isOffered(part)) {
      throw new AppError(409, 'no_google', 'Google isn’t set up on this server');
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
      throw new AppError(502, 'google', 'Google didn’t answer. Try again.');
    }

    reply.header('set-cookie', getSessionCookies(request, answer.headers));
    return { data: { url: link.url } };
  });
}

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

  app.post('/api/wall', ALSO_TABLETS, async request => {
    const { person } = z.object({ person: z.string().max(60) }).parse(request.body);

    if (!request.wall) {
      throw new AppError(400, 'not_tablet', 'Only a connected tablet can do this.');
    }

    tablets.show(request.wall, person);
    return { ok: true };
  });
}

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

  setTabletCookie(request, reply, tablets.addTablet(userId, tablet.id));
}

function setTabletCookie(request: Req, reply: FastifyReply, token: string) {
  reply.setCookie(WALL_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'strict',
    secure: isHttps(request),
    maxAge: WALL_COOKIE_AGE,
  });
}
