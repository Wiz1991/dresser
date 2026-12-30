import type { AppContext } from '../context.ts';
import { getAnalyticsAccess } from './analytics-access.ts';

const TIMEOUT = 10_000;
const PATHS = /^\/(e|i\/v\d+\/[\w/]+)\/?$/;

export async function addAnalyticsRoutes({ app, analytics, log }: AppContext) {
  const access = getAnalyticsAccess();
  if (!access) {
    return;
  }

  await app.register(async scope => {
    scope.removeAllContentTypeParsers();

    scope.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, done) =>
      done(null, body),
    );

    scope.post<{ Params: { '*': string } }>(
      '/api/analytics/*',
      { config: { tablet: true, fromBeacon: true } },
      async (request, reply) => {
        const path = `/${request.params['*']}`;
        if (!PATHS.test(path)) {
          return reply.code(404).send({ error: 'Not found.', code: 'not_found' });
        }

        if (analytics.isWanted) {
          const { search } = new URL(request.url, access.host);
          const type = request.headers['content-type'];

          await fetch(access.host + path + search, {
            method: 'POST',
            body: new Uint8Array(request.body as Buffer),
            headers: type ? { 'content-type': type } : {},
            redirect: 'error',
            signal: AbortSignal.timeout(TIMEOUT),
          }).catch(error => log.warn({ err: String(error) }, 'analytics not sent'));
        }

        return { status: 1 };
      },
    );
  });
}
