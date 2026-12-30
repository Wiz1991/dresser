import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../../domain/app-error.ts';
import type { AppContext, Req } from '../../context.ts';
import { getCurrentUserId } from '../../current-user.ts';
import { isDiskFull } from '../../storage/disk-full.ts';
import { getHeaders, getSessionCookies } from './request.ts';

export const FEW_TRIES = { rateLimit: { max: 10, timeWindow: '5 minutes' } };
export const OPEN = { config: { open: true, ...FEW_TRIES } };

export const passwordField = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(128, 'This password is too long.');

export function addOwnPasswordRoute(context: AppContext) {
  const { app, people } = context;
  const { local } = people;

  app.post('/api/password', { config: FEW_TRIES }, async (request, reply) => {
    const { current, password } = z
      .object({ current: z.string().max(200), password: passwordField })
      .parse(request.body);
    const user = local.getOrFail(getCurrentUserId());
    if (!(await local.checkPassword(user.id, current))) {
      throw new AppError(403, 'wrong_password', 'The current password is wrong.');
    }

    await local.changePassword(user.id, password);
    await signInWithPassword(context, request, reply, user.email, password);
    return { ok: true };
  });
}

export async function signInWithPassword(
  { auth }: AppContext,
  request: Req,
  reply: FastifyReply,
  email: string,
  password: string,
): Promise<boolean> {
  const answer = await auth.api
    .signInEmail({
      body: { email, password },
      headers: getHeaders(request),
      returnHeaders: true,
    })
    .catch(rethrowDiskFull);
  if (!answer) {
    return false;
  }

  reply.header('set-cookie', getSessionCookies(request, answer.headers));
  return true;
}

export function rethrowDiskFull(error: unknown) {
  if (isDiskFull(error)) {
    throw error;
  }

  return null;
}
