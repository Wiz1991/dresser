import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppContext } from '@komoda/server/context.ts';
import { setTestUser } from '@komoda/server/current-user.ts';
import { withEnv } from './environment.ts';
import { type Client, clientWith, cookieIn } from './requests.ts';
import { OWNER_EMAIL, signIn } from './session.ts';

export interface Person extends Client {
  id: string;
  email: string;
}

export type Household = Awaited<ReturnType<typeof startHousehold>>;

const NOTHING_SET = {
  ALLOWED_EMAILS: undefined,
  TRUST_PROXY: undefined,
  ANTHROPIC_API_KEY: undefined,
  GEMINI_API_KEY: undefined,
  OPENAI_API_KEY: undefined,
  OPENROUTER_API_KEY: undefined,
  AI_PROVIDER: undefined,
  IMAGE_PROVIDER: undefined,
  DRESSER_SECRET: undefined,
};

export async function startHousehold() {
  setTestUser();
  const dir = mkdtempSync(join(tmpdir(), 'dresser-'));

  withEnv({
    ...NOTHING_SET,
    WEB_DIR: join(dir, 'none'),
    MODELS_DIR: join(dir, 'none'),
    DRESSER_ALLOW_PRIVATE_FETCH: 'only',
    OPEN_METEO_BASE_URL: 'http://127.0.0.1:9',
    GEOCODE_BASE_URL: 'http://127.0.0.1:9',
  });

  const { buildApp } = await import('@komoda/server/app.ts');
  const start = () => buildApp({ db: join(dir, 'dresser.db'), dir, quiet: true });
  let server: AppContext | undefined = await start();

  const running = () => {
    if (!server) {
      throw new Error('The server is not running');
    }

    return server;
  };

  const stop = async () => {
    const stopping = server;
    server = undefined;
    await stopping?.app.close();
  };

  const client = (cookie: string) => clientWith(cookie, running);

  const household = {
    get server() {
      return running();
    },
    stranger: client(''),
    client,
    restart: async (options: { whileStopped?: () => void } = {}) => {
      await stop();
      options.whileStopped?.();
      server = await start();
    },
    enter: async (email: string): Promise<Person> => {
      const person = client(await signIn(running(), email));
      const { body } = await person.get('/api/session');
      return { ...person, email, id: body.who };
    },
    enterOwner: () => household.enter(OWNER_EMAIL),
    letIn: (email: string): Promise<Person> => {
      const list = [process.env.ALLOWED_EMAILS, email].filter(Boolean).join(', ');
      withEnv({ ALLOWED_EMAILS: list });
      return household.enter(email);
    },
    pairTablet: async (person: Client, options: { tablet?: Client; name?: string } = {}) => {
      const { tablet = household.stranger, name } = options;
      const { code } = (await person.post('/api/tablets/code')).body;
      const paired = await tablet.post('/api/tablets/pair', { code, ...(name && { name }) });
      if (paired.status !== 200) {
        throw new Error(`The tablet was not paired: ${paired.status} ${paired.text}`);
      }

      const cookie = paired.cookies.map(cookieIn).find(one => one.startsWith('dresser_wall='));
      return client(cookie ?? tablet.cookie);
    },
    close: async () => {
      await stop();
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    },
  };

  return household;
}
