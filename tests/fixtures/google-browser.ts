import type { State } from '@komoda/domain/types.ts';
import type { AppContext } from '@komoda/server/context.ts';
import type { Part } from '@komoda/server/features/session/google.ts';
import { expect } from 'vitest';
import type { startGoogle } from '../fakes/google.ts';
import { cookieIn, send } from './requests.ts';

export const GOOGLE_ENV = {
  GOOGLE_CLIENT_ID: 'client.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'the-secret',
  DRESSER_ALLOW_PRIVATE_FETCH: 'only',
  MODELS_DIR: '/nonexistent/models',
  ALLOWED_EMAILS: '',
  OPEN_METEO_BASE_URL: 'http://127.0.0.1:9',
  GEOCODE_BASE_URL: 'http://127.0.0.1:9',
};

export const ADDRESS = 'http://dresser.test:8080';
const SESSION_COOKIE = 'dresser.session_token';

type Google = ReturnType<typeof startGoogle>;
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export class Browser {
  cookies = new Map<string, string>();
  server: AppContext;
  google: Google;

  constructor(server: AppContext, google: Google) {
    this.server = server;
    this.google = google;
  }

  async open(method: Method, url: string, body?: unknown, headers: Record<string, string> = {}) {
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');

    const reply = await send(this.server, method, url, {
      body,
      headers: {
        host: 'dresser.test:8080',
        origin: ADDRESS,
        ...(cookie && { cookie }),
        ...headers,
      },
    });

    reply.cookies.forEach(line => this.#keep(line));
    return { ...reply, sentTo: String(reply.headers.location ?? '') };
  }

  #keep(line: string) {
    const [name, value] = cookieIn(line).split(/=(.*)/s);

    if (/max-age=0/i.test(line) || !value) {
      this.cookies.delete(name);
    } else {
      this.cookies.set(name, value);
    }
  }

  get isSignedIn() {
    return this.cookies.has(SESSION_COOKIE);
  }

  cookiesOfTheWayThere() {
    return new Map([...this.cookies].filter(([name]) => name !== SESSION_COOKIE));
  }

  pressSignIn(headers?: Record<string, string>) {
    const body = { provider: 'google', callbackURL: '/', errorCallbackURL: '/' };
    return this.open('POST', '/api/auth/sign-in/social', body, headers);
  }

  async allowSignIn(email: string) {
    const pressed = await this.pressSignIn();
    expect(pressed.status, pressed.text).toBe(200);
    return this.google.allow(pressed.body.url, email);
  }

  async signIn(email: string) {
    const { asked, origin, back } = await this.allowSignIn(email);
    return { asked, origin, ...(await this.open('GET', back)) };
  }

  async connect(part: Part, email: string, options: { withoutMail?: boolean } = {}) {
    const pressed = await this.open('POST', '/api/google/' + part);
    expect(pressed.status, pressed.text).toBe(200);
    const { asked, back } = this.google.allow(pressed.body.data.url, email, options);
    return { asked, ...(await this.open('GET', back)) };
  }

  state = async (): Promise<State> => (await this.open('GET', '/api/state')).body;
}
