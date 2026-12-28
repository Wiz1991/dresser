// Signs in the way the link from server/sign-in.ts does: the real route sets the real cookie.
import type { AppContext } from '../../server/context.ts';
import { createOneTimeToken } from '../../server/features/session/auth.ts';
export const OWNER_EMAIL = 'ann@example.com';
/** Gives the cookie of this address. It has to be on the list already; the owner always is. */
export async function signIn(context: AppContext, email = OWNER_EMAIL): Promise<string> {
  const x = await context.app.inject({
    url: `/api/auth/magic-link/verify?token=${await createOneTimeToken(context.auth, email)}&callbackURL=%2F`,
  });
  const c = [x.headers['set-cookie']].flat().find(c => c?.startsWith('dresser.session_token='));
  if (!c) {
    throw new Error(`${email} was not signed in: ${x.statusCode} ${x.headers.location ?? x.body}`);
  }
  return c.split(';')[0];
}
