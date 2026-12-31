import { env } from 'cloudflare:workers';
import { checkServerSettings } from '@komoda/server/server-settings.ts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HUMAN, startFakeCloudflare } from '../../fakes/cloudflare.ts';
import { startGoogle } from '../../fakes/google.ts';
import { withEnv } from '../../fixtures/environment.ts';
import { Browser, GOOGLE_ENV } from '../../fixtures/google-browser.ts';
import { type Household, startHousehold } from '../../fixtures/household.ts';
import { OWNER_EMAIL } from '../../fixtures/session.ts';

const BEN = 'ben@example.com';
const EVE = 'eve@example.com';
const PASSWORD = 'seven brown coats';
const NEW_PASSWORD = 'eight brown coats';
const YES = { adult: true, terms: true };

const EMAIL = {
  EMAIL_SIGN_IN: 'on',
  MAIL_FROM: 'hello@komoda.test',
};

const OPEN = {
  SIGN_UP: 'open',
  TERMS_URL: 'https://komoda.test/terms',
  PRIVACY_URL: 'https://komoda.test/privacy',
  TURNSTILE_SITE_KEY: 'site-key',
  TURNSTILE_SECRET_KEY: 'secret-key',
};

const NOTHING = Object.fromEntries(
  [...Object.keys({ ...EMAIL, ...OPEN }), 'MAIL_DAILY_LIMIT'].map(name => [name, undefined]),
);

let household: Household;
let google: ReturnType<typeof startGoogle>;
let cloudflare: Awaited<ReturnType<typeof startFakeCloudflare>>;

const start = async (settings: Record<string, string>) => {
  cloudflare = await startFakeCloudflare();
  env.EMAIL = { send: cloudflare.send };
  withEnv({ ...GOOGLE_ENV, OWNER_EMAIL, ...NOTHING, ...cloudflare.env, ...settings });
  google = startGoogle([{ sub: '2', email: BEN, name: 'Ben' }]);
  household = await startHousehold();
};

const visit = () => new Browser(household.server, google);

const askCode = (browser: Browser, email: string, person = HUMAN) =>
  browser.open('POST', '/api/email/code', { email, person });

const choosePassword = async (browser: Browser, email: string, password = PASSWORD) => {
  const asked = await askCode(browser, email);
  expect(asked.status, asked.text).toBe(200);
  const code = cloudflare.getCode(email.toLowerCase());
  return browser.open('POST', '/api/email/account', { email, code, password });
};

const signUp = async (email: string) => {
  const browser = visit();
  const made = await choosePassword(browser, email);
  expect(made.status, made.text).toBe(200);
  expect((await browser.open('POST', '/api/agreement', YES)).status).toBe(200);
  return browser;
};

const signIn = (browser: Browser, email: string, password = PASSWORD) =>
  browser.open('POST', '/api/email/sign-in', { email, password });

const getEmails = () => household.server.people.getAll().map(({ email }) => email);

afterEach(async () => {
  google.close();
  await household.close();
  await cloudflare.close();
  delete env.EMAIL;
});

describe('signing up with an email address', () => {
  beforeEach(() => start({ ...EMAIL, ...OPEN }));

  it('proves the address, then asks for age and terms like with Google', async () => {
    const browser = visit();
    const { body } = await browser.open('GET', '/api/session');
    expect(body).toMatchObject({ email: true, canSignUp: true, botCheck: 'site-key' });

    expect((await choosePassword(browser, 'Ben@Example.com')).status).toBe(200);
    expect((await browser.open('GET', '/api/state')).body.code).toBe('must_agree');
    expect((await browser.open('POST', '/api/agreement', YES)).status).toBe(200);

    const { me } = await browser.state();
    expect(me).toMatchObject({ email: BEN, hasPassword: true, bodyConsent: 'needed' });
    expect((await signIn(visit(), BEN)).status).toBe(200);
  });

  it('sends the code from the address of the server', async () => {
    await askCode(visit(), BEN);

    expect(cloudflare.mails).toHaveLength(1);

    expect(cloudflare.mails[0]).toMatchObject({
      to: BEN,
      from: { email: 'hello@komoda.test', name: 'Komoda' },
      subject: expect.stringMatching(/^\d{6} is your Komoda code$/),
    });
  });

  it('makes no account before the code is typed', async () => {
    await askCode(visit(), BEN);
    const wrong = cloudflare.getCode(BEN) === '000000' ? '111111' : '000000';

    const answer = await visit().open('POST', '/api/email/account', {
      email: BEN,
      code: wrong,
      password: PASSWORD,
    });

    expect(answer.body.code).toBe('wrong_code');
    expect(getEmails()).toEqual([OWNER_EMAIL]);
  });

  it('takes a code once, and not after five wrong ones', async () => {
    const ben = await signUp(BEN);
    const code = cloudflare.getCode(BEN);
    const again = { email: BEN, code, password: NEW_PASSWORD };
    expect((await visit().open('POST', '/api/email/account', again)).status).toBe(403);

    await askCode(visit(), EVE);
    const right = cloudflare.getCode(EVE)!;
    const wrong = right === '000000' ? '111111' : '000000';
    const type = (typed: string) =>
      visit().open('POST', '/api/email/account', { email: EVE, code: typed, password: PASSWORD });

    for (let attempt = 0; attempt < 5; attempt++) {
      expect((await type(wrong)).status).toBe(403);
    }

    expect((await type(right)).status).toBe(403);
    expect((await ben.open('GET', '/api/state')).status).toBe(200);
  });

  it('keeps the code when the password is too short', async () => {
    const browser = visit();

    expect((await choosePassword(browser, BEN, 'short')).status).toBe(400);
    const code = cloudflare.getCode(BEN);
    const body = { email: BEN, code, password: PASSWORD };
    expect((await browser.open('POST', '/api/email/account', body)).status).toBe(200);
  });

  it('sends nothing for a bot', async () => {
    expect((await askCode(visit(), BEN, 'a-bot')).body.code).toBe('bot_check');
    expect((await visit().open('POST', '/api/email/code', { email: BEN })).status).toBe(403);
    expect(cloudflare.mails).toEqual([]);
  });

  it('answers the same for an address that has an account', async () => {
    await signUp(BEN);

    const known = await askCode(visit(), BEN);
    const unknown = await askCode(visit(), EVE);

    expect([known.status, known.text]).toEqual([unknown.status, unknown.text]);

    const texts = [BEN, EVE].map(email =>
      cloudflare.mails.findLast(({ to }) => to === email)!.text.replace(/\d{6}/, ''),
    );

    expect(texts[0]).toBe(texts[1]);
  });

  it('opens no address of the library to visitors', async () => {
    for (const path of [
      'sign-up/email',
      'sign-in/email',
      'sign-in/email-otp',
      'email-otp/send-verification-otp',
      'email-otp/check-verification-otp',
      'email-otp/reset-password',
      'request-password-reset',
    ]) {
      const body = { email: BEN, password: PASSWORD, type: 'sign-in', otp: '000000' };
      expect((await visit().open('POST', `/api/auth/${path}`, body)).status, path).toBe(404);
    }
  });
});

describe('a password and Google together', () => {
  beforeEach(() => start({ ...EMAIL, ...OPEN }));

  it('are one account when Google comes second', async () => {
    const ben = await signUp(BEN);
    const { who } = await ben.state();
    const withGoogle = visit();

    await withGoogle.signIn(BEN);

    expect((await withGoogle.state()).who).toBe(who);
    expect((await signIn(visit(), BEN)).status).toBe(200);
  });

  it('are one account when the password comes second', async () => {
    const withGoogle = visit();
    await withGoogle.signIn(BEN);
    await withGoogle.open('POST', '/api/agreement', YES);
    const { who, me } = await withGoogle.state();
    expect(me?.hasPassword).toBe(false);
    const browser = visit();

    expect((await choosePassword(browser, BEN)).status).toBe(200);

    expect((await browser.state()).who).toBe(who);
    expect((await visit().signIn(BEN)).sentTo).not.toContain('error=');
  });
});

describe('passwords', () => {
  beforeEach(() => start({ ...EMAIL, ...OPEN }));

  it('are replaced with a code, which signs out every device', async () => {
    const ben = await signUp(BEN);

    expect((await choosePassword(visit(), BEN, NEW_PASSWORD)).status).toBe(200);

    expect((await ben.open('GET', '/api/state')).status).toBe(401);
    expect((await signIn(visit(), BEN)).body.code).toBe('wrong_password');
    expect((await signIn(visit(), BEN, NEW_PASSWORD)).status).toBe(200);
  });

  it('are changed by whoever knows the old one', async () => {
    const ben = await signUp(BEN);
    const change = (current: string) =>
      ben.open('POST', '/api/password', { current, password: NEW_PASSWORD });

    expect((await change('not this one')).status).toBe(403);
    expect((await change(PASSWORD)).status).toBe(200);
    expect((await ben.open('GET', '/api/state')).status).toBe(200);
    expect((await signIn(visit(), BEN, NEW_PASSWORD)).status).toBe(200);
  });

  it('can be guessed at most 20 times for one account, from any number of addresses', async () => {
    await signUp(BEN);

    const tryPassword = (password: string, count: number) =>
      household.stranger.post(
        '/api/email/sign-in',
        { email: BEN, password },
        { ip: `203.0.113.${count}` },
      );

    for (let count = 1; count <= 20; count++) {
      expect((await tryPassword(`guess ${count}`, count)).status).toBe(403);
    }

    expect((await tryPassword(PASSWORD, 21)).status, 'not even the right one').toBe(429);
  });

  it('say the same for a wrong one and for an unknown address', async () => {
    await signUp(BEN);

    const wrong = await signIn(visit(), BEN, NEW_PASSWORD);
    const unknown = await signIn(visit(), EVE);

    expect([wrong.status, wrong.text]).toEqual([unknown.status, unknown.text]);
  });

  it('let nobody back in whom the owner removed', async () => {
    const owner = await household.enterOwner();
    const { who } = await (await signUp(BEN)).state();
    expect((await owner.delete(`/api/people/${who}`)).status).toBe(200);
    const before = cloudflare.mails.length;

    expect((await signIn(visit(), BEN)).status).toBe(403);
    expect((await askCode(visit(), BEN)).status).toBe(200);
    expect(cloudflare.mails).toHaveLength(before);
  });
});

describe('sending', () => {
  it('stops after five codes in an hour for one mailbox', async () => {
    await start({ ...EMAIL, ...OPEN });
    const spellings = ['ben@gmail.com', 'b.en@gmail.com', 'be.n@gmail.com'];

    for (let round = 0; round < 5; round++) {
      expect((await askCode(visit(), spellings[round % 3])).status).toBe(200);
    }

    const refused = await askCode(visit(), 'b.e.n@gmail.com');
    expect([refused.status, refused.body.code]).toEqual([429, 'slow_down']);
    expect((await askCode(visit(), EVE)).status).toBe(200);
  });

  it('stops at the limit of the day, also after a restart', async () => {
    await start({ ...EMAIL, ...OPEN, MAIL_DAILY_LIMIT: '1' });
    expect((await askCode(visit(), BEN)).status).toBe(200);
    await household.restart();

    expect((await askCode(visit(), EVE)).body.code).toBe('mail_limit');
    expect(cloudflare.mails).toHaveLength(1);
  });

  it('says so when Cloudflare takes no mail', async () => {
    await start({ ...EMAIL, ...OPEN });
    cloudflare.state.isDown = true;

    const answer = await askCode(visit(), BEN);

    expect([answer.status, answer.body.code]).toEqual([502, 'mail_failed']);
  });
});

describe('a server without open sign-up', () => {
  it('sends codes only to people on the list', async () => {
    await start(EMAIL);
    withEnv({ ALLOWED_EMAILS: BEN });

    expect((await askCode(visit(), EVE)).status).toBe(200);
    expect(cloudflare.mails).toEqual([]);
    const ben = visit();
    expect((await choosePassword(ben, BEN)).status).toBe(200);
    expect((await ben.state()).me?.bodyConsent).toBeUndefined();
  });

  it('has none of it until it is switched on', async () => {
    await start({});

    const owner = await household.enterOwner();

    for (const path of ['email/code', 'email/account', 'email/sign-in', 'password']) {
      expect((await owner.post(`/api/${path}`, {})).status, path).toBe(404);
    }

    const { headers } = await visit().open('GET', '/api/session');
    expect(headers['content-security-policy']).not.toContain('challenges.cloudflare.com');
  });
});

it.each([
  [{ EMAIL_SIGN_IN: 'yes' }, 'must be on or off'],
  [{ EMAIL_SIGN_IN: 'on' }, 'needs MAIL_FROM'],
  [{ ...EMAIL, MAIL_FROM: 'Komoda <a@b.c>' }, 'MAIL_FROM must be'],
  [{ ...EMAIL, MAIL_DAILY_LIMIT: '0' }, 'MAIL_DAILY_LIMIT must be'],
  [{ ...EMAIL, ...OPEN, TURNSTILE_SECRET_KEY: '' }, 'needs TURNSTILE_SITE_KEY'],
])('does not start with %o', async (settings, reason) => {
  await start({});
  withEnv(settings);

  expect(checkServerSettings).toThrow(reason);
});
