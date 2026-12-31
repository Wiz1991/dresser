import { z } from 'zod';
import { normaliseEmail } from './addresses.ts';
import { sha256 } from './hash.ts';

const LOCAL_DOMAIN = '@people.invalid';
export const NOBODY = 'nobody@dresser.invalid';

export const normaliseName = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ');

const INVISIBLE =
  /(?![\u200c\u200d\ufe0e\ufe0f\u{e0020}-\u{e007f}])[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\u2800]/gu;
const HAS_VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

export function cleanName(name: string): string {
  const visible = normaliseName(name.replace(/\s/g, ' ').replace(INVISIBLE, ''));
  return HAS_VISIBLE.test(visible) ? visible.replace(/^[\u200c\u200d]+|[\u200c\u200d]+$/g, '') : '';
}

export const looksLike = (name: string, other: string) =>
  withoutJoiners(name) === withoutJoiners(other);

const withoutJoiners = (name: string) =>
  cleanName(name)
    .replace(/[\u200c\u200d\ufe0e\ufe0f]/g, '')
    .toLowerCase();

export function getLocalEmail(name: string): string {
  const email = normaliseEmail(name);

  return z.email().safeParse(email).success
    ? email
    : sha256(normaliseName(name).toLowerCase()).slice(0, 32) + LOCAL_DOMAIN;
}

export const isLocal = (email: string) => email.endsWith(LOCAL_DOMAIN);

export const getSignInName = (user: { name: string; email: string }) =>
  isLocal(user.email) ? user.name : user.email;
