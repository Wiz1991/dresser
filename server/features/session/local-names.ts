// People without an email address. Better Auth knows everybody by one, so a name gets an address made from it that cannot exist anywhere.
import { z } from 'zod';
import { normaliseEmail } from './addresses.ts';
import { sha256 } from './hash.ts';

const LOCAL_DOMAIN = '@people.invalid';
/** The owner of a new server, until somebody has made themselves known. */
export const NOBODY = 'nobody@dresser.invalid';

export const normaliseName = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ');

/** The address of whoever signs in with this name. Capitals make no difference. An email address stands for itself, so that people from before a change of SIGN_IN keep their wardrobe. */
export function getLocalEmail(name: string): string {
  const email = normaliseEmail(name);
  return z.email().safeParse(email).success
    ? email
    : sha256(normaliseName(name).toLowerCase()).slice(0, 32) + LOCAL_DOMAIN;
}

export const isLocal = (email: string) => email.endsWith(LOCAL_DOMAIN);

/** What somebody types to sign in. */
export const getSignInName = (user: { name: string; email: string }) =>
  isLocal(user.email) ? user.name : user.email;
