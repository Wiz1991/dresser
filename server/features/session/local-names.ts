import { z } from 'zod';
import { normaliseEmail } from './addresses.ts';
import { sha256 } from './hash.ts';

const LOCAL_DOMAIN = '@people.invalid';
export const NOBODY = 'nobody@dresser.invalid';

export const normaliseName = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ');

export function getLocalEmail(name: string): string {
  const email = normaliseEmail(name);

  return z.email().safeParse(email).success
    ? email
    : sha256(normaliseName(name).toLowerCase()).slice(0, 32) + LOCAL_DOMAIN;
}

export const isLocal = (email: string) => email.endsWith(LOCAL_DOMAIN);

export const getSignInName = (user: { name: string; email: string }) =>
  isLocal(user.email) ? user.name : user.email;
