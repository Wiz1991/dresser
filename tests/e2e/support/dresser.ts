import type { Changed, Item, State } from '../../../domain/types.ts';
import { docker, IMAGE, LABEL, NAME_PREFIX, run } from './docker.ts';
import { fakes, fromContainer } from './fakes.ts';
import { pause, testZone } from './time.ts';

export const OWNER = 'ann@example.com';

const STOP_SECONDS = '15';
const PORT_TRIES = 6;
const START_TRIES = 1200;

export interface DresserOptions {
  env?: Record<string, string>;
  keys?: boolean;
  args?: string[];
}

export class Dresser {
  name = `${NAME_PREFIX}${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  port = 0;
  cookie = '';
  options: DresserOptions;

  constructor(options: DresserOptions = {}) {
    this.options = options;
  }

  get url() {
    return `http://localhost:${this.port}`;
  }

  async start(image = IMAGE) {
    for (let attempt = 1; ; attempt++) {
      this.port ||= 18100 + Math.floor(Math.random() * 1800);

      try {
        await this.runContainer(image);
        break;
      } catch (error) {
        await docker('rm', '-f', this.name).catch(() => '');
        const portIsTaken = /port is already allocated|address already in use/.test(String(error));
        if (attempt >= PORT_TRIES || !portIsTaken) {
          throw error;
        }

        this.port = 0;
      }
    }

    await this.waitUntilReady();
    return this;
  }

  private runContainer(image: string) {
    const variables = Object.entries(this.environment()).flatMap(([name, value]) => [
      '-e',
      `${name}=${value}`,
    ]);

    return docker(
      'run',
      '-d',
      ...['--name', this.name],
      ...['--label', LABEL],
      ...['-p', `127.0.0.1:${this.port}:8080`],
      ...['-v', `${this.name}:/data`],
      ...['--add-host', 'host.docker.internal:host-gateway'],
      '--init',
      '--read-only',
      ...['--tmpfs', '/tmp:size=256m,mode=1777'],
      ...['--cap-drop', 'ALL'],
      ...['--security-opt', 'no-new-privileges:true'],
      ...(this.options.args ?? []),
      ...variables,
      image,
    );
  }

  private environment() {
    const env: Record<string, string> = {
      TZ: testZone(),
      OWNER_EMAIL: OWNER,
      DRESSER_ALLOW_PRIVATE_FETCH: '1',
      RATES_URL: 'http://127.0.0.1:9/',
    };

    for (const [name, value] of Object.entries(fakes().env)) {
      const isAddress = /_URL$|_HOST$|_PORT$/.test(name);

      if (isAddress) {
        env[name] = fromContainer(value);
      } else if (this.options.keys) {
        env[name] = name === 'S3_ENDPOINT' ? fromContainer(value) : value;
      }
    }

    if (env.S3_BUCKET) {
      env.S3_PREFIX = this.name;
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

      if (attempt % 40 === 0 && !(await this.isRunning())) {
        break;
      }

      await pause(50);
    }

    throw new Error(`Komoda did not start:\n${await this.logs()}`);
  }

  private async isRunning() {
    return (await docker('inspect', '-f', '{{.State.Running}}', this.name)) === 'true';
  }

  async logs() {
    try {
      const { stdout, stderr } = await run('docker', ['logs', this.name]);
      return stdout + stderr;
    } catch (error) {
      return String(error);
    }
  }

  async putFile(name: string, text: string) {
    const script = `require('node:fs').writeFileSync(${JSON.stringify(`/data/${name}`)}, ${JSON.stringify(text)})`;
    await docker('exec', this.name, 'node', '-e', script);
  }

  async restart() {
    await docker('restart', '-t', STOP_SECONDS, this.name);
    await this.waitUntilReady();
  }

  async replace(image = IMAGE) {
    await this.stop();
    await docker('rm', this.name);
    await this.start(image);
  }

  async stop() {
    await docker('stop', '-t', STOP_SECONDS, this.name);
  }

  async remove() {
    await docker('rm', '-f', this.name).catch(() => '');
    await docker('volume', 'rm', '-f', this.name).catch(() => '');
  }

  private runInside(script: string) {
    return docker('exec', this.name, 'node', '-e', script);
  }

  async openPassageTo(port: string) {
    const passage = `
      const net = require('net');
      net.createServer(inside => {
        const outside = net.connect(${port}, 'host.docker.internal');
        inside.pipe(outside).pipe(inside);
        inside.on('error', () => outside.destroy());
        outside.on('error', () => inside.destroy());
      }).listen(${port}, '127.0.0.1')`;

    const knock = `
      require('net').connect(${port}, '127.0.0.1')
        .on('connect', () => process.exit(0))
        .on('error', () => process.exit(1))`;

    await docker('exec', '-d', this.name, 'node', '-e', passage);

    for (let attempt = 0; attempt < 60; attempt++) {
      const isOpen = await this.runInside(knock).then(
        () => true,
        () => false,
      );
      if (isOpen) {
        return;
      }

      await pause(250);
    }

    throw new Error(`The passage to port ${port} did not open`);
  }

  async signInLink(email = OWNER) {
    const output = await docker('exec', this.name, 'node', 'server/sign-in.ts', email);
    const link = /http\S+/.exec(output)![0];
    const path = link.slice(new URL(link).origin.length);
    return this.url + path;
  }

  async makeSignedUp(email: string) {
    const script = `
      const Database = require('better-sqlite3');
      import('./server/paths.ts').then(({ getDataDir }) => {
        const database = new Database(getDataDir() + '/dresser.db');
        const id = database.prepare('select id from users where email = ?').pluck().get('${email}');
        database.prepare("insert into user_values (user_id, key, value) values (?, 'sign-up', ?)")
          .run(id, JSON.stringify({ at: Date.now() }));
      })`;

    await this.runInside(script);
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
