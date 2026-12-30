import { AppError } from '../domain/app-error.ts';
import { pack, unpack } from './wire.ts';

export const asked: Record<string, number> = {};

export async function askHome(what: string, question: unknown) {
  asked[what] = (asked[what] ?? 0) + 1;

  const answer = await send(`${process.env.HELPER_URL}/${what}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.HELPER_KEY}` },
    body: pack(question) as BodyInit,
  });

  const reply = unpack(Buffer.from(await answer.arrayBuffer()));

  if (reply.failed) {
    throw new Error(reply.failed);
  }

  return reply.value;
}

async function send(url: string, request: RequestInit) {
  const answer = await fetch(url, request).catch(() => null);

  if (!answer?.ok) {
    throw new AppError(503, 'home_off', 'Komoda’s computer at home is off. Try again later.');
  }

  return answer;
}
