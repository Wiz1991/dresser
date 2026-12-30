import { AppError } from '../../../domain/app-error.ts';
import type { Req } from '../../context.ts';
import { BOT_CHECK_ORIGIN } from '../../http/security-headers.ts';

const VERIFY_URL = `${BOT_CHECK_ORIGIN}/turnstile/v0/siteverify`;
const LONGEST_TOKEN = 2048;
const TIMEOUT = 10_000;

export function getBotCheck() {
  const siteKey = process.env.TURNSTILE_SITE_KEY?.trim();
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim();
  return siteKey && secretKey ? { siteKey, secretKey } : null;
}

export async function refuseBots(request: Req, token = '') {
  const keys = getBotCheck();
  if (!keys) {
    return;
  }

  const isPerson =
    token && token.length <= LONGEST_TOKEN && (await verify(keys.secretKey, token, request.ip));

  if (!isPerson) {
    throw new AppError(403, 'bot_check', 'Komoda couldn’t check that you’re a person. Try again.');
  }
}

async function verify(secret: string, response: string, remoteip: string): Promise<boolean> {
  try {
    const answer = await fetch(process.env.TURNSTILE_VERIFY_URL || VERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret, response, remoteip }),
      signal: AbortSignal.timeout(TIMEOUT),
    });

    const { success } = (await answer.json()) as { success?: boolean };
    return success === true;
  } catch {
    return false;
  }
}
