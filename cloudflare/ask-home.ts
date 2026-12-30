import { pack, unpack } from './wire.ts';

export const asked: Record<string, number> = {};

export async function askHome(what: string, question: unknown) {
  asked[what] = (asked[what] ?? 0) + 1;

  const answer = await fetch(`${process.env.HELPER_URL}/${what}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.HELPER_KEY}` },
    body: pack(question) as BodyInit,
  });

  if (!answer.ok) {
    throw new Error(`The helper at home answered ${answer.status}`);
  }

  const reply = unpack(Buffer.from(await answer.arrayBuffer()));

  if (reply.failed) {
    throw new Error(reply.failed);
  }

  return reply.value;
}
