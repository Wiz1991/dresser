import { randomBytes } from 'node:crypto';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { emailOTP } from 'better-auth/plugins/email-otp';
import { magicLink } from 'better-auth/plugins/magic-link';
import { eq } from 'drizzle-orm';
import type { Db } from '../../database/db.ts';
import { accounts, sessions, users, verifications } from '../../database/schema/index.ts';
import { isSignUpOpen } from '../../server-settings.ts';
import { hasAccess } from './access.ts';
import { getListedEmail, isAllowed, normaliseEmail } from './addresses.ts';
import { getGoogleParts, hasGoogle, type Part } from './google.ts';
import { sha256 } from './hash.ts';
import type { People } from './people.ts';
import { getSignInWay, hasEmailSignIn } from './sign-in-way.ts';
import { rememberSignUp } from './sign-up.ts';

const DAY_SECONDS = 86400;
const LINK_SECONDS = 600;
export const CODE_MINUTES = 10;
const MOST_WRONG_CODES = 5;
const NOT_LISTED = {
  error: 'not_allowed',
  errorDescription: 'This email address isn’t on the list. Ask the server’s owner to add it.',
};

interface AuthOptions {
  db: Db;
  secret: string;
  people: People;
  warn: (text: string) => void;
  onGranted?: (userId: string, part: Part) => void;
}

interface SavedAccount {
  userId?: string;
  scope?: string | null;
  accessToken?: string | null;
}

export function makeAuth({ db, secret, people, warn, onGranted }: AuthOptions) {
  const reportGranted = async (account: SavedAccount | null) => {
    if (!account?.userId || !account.accessToken) {
      return;
    }

    for (const part of getGoogleParts(account.scope)) {
      onGranted?.(account.userId, part);
    }
  };

  const way = getSignInWay();

  return betterAuth({
    appName: 'Komoda',
    secret,
    basePath: '/api/auth',
    telemetry: { enabled: false },
    logger: {
      level: 'warn',
      log: (_level, message) => {
        if (!/base url/i.test(message)) {
          warn(message);
        }
      },
    },
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: { user: users, session: sessions, account: accounts, verification: verifications },
    }),
    emailAndPassword: { enabled: way === 'password' || hasEmailSignIn(), disableSignUp: true },
    socialProviders: hasGoogle() ? { google: getGoogleProvider() } : {},
    user: {
      validateUserInfo: ({ user, source }) => {
        const isSecondMailbox = source.action === 'link-account';
        if (isSecondMailbox && way !== 'google') {
          return;
        }

        const isWelcome = user.emailVerified !== false && mayEnter(db, String(user.email ?? ''));
        if (!isSecondMailbox && (way !== 'google' || !isWelcome)) {
          return NOT_LISTED;
        }

        people.fillInName(String(user.email), String(user.name ?? ''));
      },
    },
    session: { expiresIn: 365 * DAY_SECONDS, updateAge: DAY_SECONDS },
    account: ACCOUNT_OPTIONS,
    databaseHooks: {
      account: { create: { after: reportGranted }, update: { after: reportGranted } },
      user: {
        create: {
          after: async user => {
            rememberSignUp(people.store, user);
            people.prepareWardrobe(user.id);
          },
        },
      },
      session: { create: { before: async session => refuseUnlisted(db, session.userId) } },
    },
    plugins: [linkFromTheServer(), codeByEmail()],
    disabledPaths: ['/sign-in/magic-link', ...(way === 'google' ? [] : LOCAL_ONLY)],
    rateLimit: { enabled: false },
    advanced: {
      disableOriginCheck: false,
      disableCSRFCheck: false,
      cookiePrefix: 'dresser',
      useSecureCookies: false,
    },
  });
}

export type Auth = ReturnType<typeof makeAuth>;

const LOCAL_ONLY = [
  '/sign-in/social',
  '/sign-in/email',
  '/sign-up/email',
  '/change-password',
  '/verify-password',
  '/request-password-reset',
  '/reset-password',
];

const ACCOUNT_OPTIONS = {
  encryptOAuthTokens: true,
  updateAccountOnSignIn: false,
  accountLinking: {
    enabled: true,
    allowDifferentEmails: true,
  },
};

const getGoogleProvider = () => ({
  clientId: process.env.GOOGLE_CLIENT_ID!,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
  prompt: 'select_account' as const,
  mapProfileToUser: (profile: { email: string }) => ({ email: getListedEmail(profile.email) }),
});

const linkFromTheServer = () =>
  magicLink({
    expiresIn: LINK_SECONDS,
    disableSignUp: false,
    storeToken: { type: 'custom-hasher', hash: async token => sha256(token) },
    sendMagicLink: async () => {},
  });

const codeByEmail = () =>
  emailOTP({
    expiresIn: CODE_MINUTES * 60,
    allowedAttempts: MOST_WRONG_CODES,
    storeOTP: 'hashed',
    sendVerificationOTP: async () => {},
  });

export function mayEnter(db: Db, address: string): boolean {
  const email = normaliseEmail(address);

  const known = db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.email, email))
    .get();

  return known ? hasAccess(db, known) : isAllowed(email) || isSignUpOpen();
}

function refuseUnlisted(db: Db, userId: string) {
  const user = db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .get();

  if (!user || !hasAccess(db, user)) {
    throw new APIError('FORBIDDEN', {
      message: 'This email address isn’t on the list. Ask the server’s owner to add it.',
      code: 'not_allowed',
    });
  }
}

export async function createOneTimeToken(auth: Auth, email: string) {
  const token = randomBytes(32).toString('base64url');
  const { internalAdapter } = await auth.$context;

  await internalAdapter.createVerificationValue({
    identifier: 'magic-link:' + sha256(token),
    value: JSON.stringify({ type: 'magic-link', email: normaliseEmail(email) }),
    expiresAt: new Date(Date.now() + LINK_SECONDS * 1000),
  });

  return token;
}
