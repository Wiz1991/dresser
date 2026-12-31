import type { Changed, Item, State } from '@komoda/domain/types.ts';
import { fakes } from './fakes.ts';
import { pause, testZone } from './time.ts';
import { WorkerProcess } from './worker-process.ts';

export const OWNER = 'ann@example.com';

const START_TRIES = 1200;

export interface DresserOptions {
  env?: Record<string, string>;
  keys?: boolean;
}

export class Dresser {
  worker = new WorkerProcess();
  cookie = '';
  options: DresserOptions;

  constructor(options: DresserOptions = {}) {
    this.options = options;
  }

  get url() {
    return `http://localhost:${this.worker.port}`;
  }

  async start() {
    await this.worker.start(this.environment());
    await this.waitUntilReady();
    return this;
  }

  private environment() {
    const env: Record<string, string> = {
      DRESSER_SECRET: 'made-up-secret-for-the-test',
      OWNER_EMAIL: OWNER,
      DRESSER_ALLOW_PRIVATE_FETCH: '1',
      RATES_URL: 'http://127.0.0.1:9/',
    };

    for (const [name, value] of Object.entries(fakes().env)) {
      const isAddress = /_URL$|_HOST$|_PORT$/.test(name);

      if (isAddress || this.options.keys) {
        env[name] = value;
      }
    }

    return { ...env, ...this.options.env };
  }

  async waitUntilReady() {
    for (let attempt = 1; attempt <= START_TRIES; attempt++) {
      try {
        const health = await fetch(`${this.url}/healthz`);
        if (health.ok) {
          return;
        }
      } catch {}

      if (attempt % 40 === 0 && !this.worker.isRunning) {
        break;
      }

      await pause(50);
    }

    throw new Error(`Komoda did not start:\n${this.logs()}`);
  }

  logs() {
    return this.worker.readLog();
  }

  async putFile(name: string, text: string) {
    await this.test(`/_file?name=${name}`, text);
  }

  async restart() {
    await this.stop();
    await this.start();
  }

  async stop() {
    await this.worker.stop();
  }

  async kill() {
    await this.worker.stop('SIGKILL');
  }

  async remove() {
    await this.worker.remove();
  }

  private async test(path: string, body?: string) {
    const answer = await fetch(this.url + path, { method: body ? 'POST' : 'GET', body });
    const text = await answer.text();

    if (!answer.ok) {
      throw new Error(`${path}: ${text}`);
    }

    return text;
  }

  query(text: string, ...values: unknown[]) {
    return this.test('/_sql', JSON.stringify({ text, values }));
  }

  async signInLink(email = OWNER) {
    const link = new URL(await this.test(`/_sign-in?email=${encodeURIComponent(email)}`));
    return this.url + link.pathname + link.search;
  }

  async makeSignedUp(email: string) {
    await this.query(
      "insert into user_values (user_id, key, value) select id, 'sign-up', ? from users where email = ?",
      JSON.stringify({ at: Date.now() }),
      email,
    );
  }

  async signIn(email = OWNER) {
    const answer = await fetch(await this.signInLink(email), { redirect: 'manual' });
    const cookie = answer.headers
      .getSetCookie()
      .find(header => header.startsWith('dresser.session_token='));

    if (!cookie) {
      const location = answer.headers.get('location');
      throw new Error(`${email} was not signed in: ${answer.status} ${location}`);
    }

    return withoutAttributes(cookie);
  }

  async signInAsOwner() {
    this.cookie = await this.signIn();
    await this.call('POST', '/api/zone', { zone: testZone(), ago: 0 });
  }

  async call<T = any>(
    method: string,
    path: string,
    body?: unknown,
    cookie = this.cookie,
  ): Promise<T> {
    const isForm = body instanceof FormData;
    const isJson = body !== undefined && !isForm;

    const answer = await fetch(this.url + path, {
      method,
      headers: {
        'x-dresser': '1',
        cookie,
        ...(isJson && { 'content-type': 'application/json' }),
      },
      body: isJson ? JSON.stringify(body) : (body as FormData | undefined),
    });

    const newCookie = answer.headers.getSetCookie().find(header => /^dresser[._]/.test(header));
    if (newCookie && !cookie) {
      this.cookie = withoutAttributes(newCookie);
    }

    const hasJson = answer.headers.get('content-type')?.includes('json');
    const content: any = hasJson ? await answer.json() : null;

    if (!answer.ok) {
      const error = new Error(`${method} ${path}: ${answer.status} ${content?.error ?? ''}`);
      throw Object.assign(error, { status: answer.status, code: content?.code });
    }

    return content;
  }

  change(method: string, path: string, body?: unknown) {
    return this.call<Changed<any>>(method, path, body);
  }

  get(path: string, headers: Record<string, string> = {}) {
    return fetch(this.url + path, { headers });
  }

  state(cookie = this.cookie) {
    return this.call<State>('GET', '/api/state', undefined, cookie);
  }

  async item(id: string) {
    return itemIn(await this.state(), id);
  }

  async until<T>(find: (state: State) => T, milliseconds = 10_000): Promise<NonNullable<T>> {
    const end = Date.now() + milliseconds;

    for (;;) {
      const found = find(await this.state());
      if (found) {
        return found;
      }
      if (Date.now() > end) {
        throw new Error(`Waited too long for: ${find}`);
      }

      await pause(200);
    }
  }

  untilState(isSo: (state: State) => unknown, milliseconds?: number) {
    return this.until(state => (isSo(state) ? state : null), milliseconds);
  }
}

const withoutAttributes = (setCookie: string) => setCookie.split(';')[0];

export const itemIn = (state: State, id: string): Item => state.items.find(item => item.id === id)!;

export const outingsIn = (state: State) => state.day.filter(outing => !outing.home);

export const homeOutfitIn = (state: State) =>
  state.day.findLast(outing => outing.home && !outing.end);
