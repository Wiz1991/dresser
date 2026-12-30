import { pack, unpack } from '../bindings/wire.ts';

type Send = (question?: BodyInit) => Promise<Response>;

let send: Send | undefined;

export const setVoice = (way: Send | undefined) => {
  send = way;
};

export const wakeVoice = () => {
  send?.().catch(() => {});
};

export async function askVoice(question: unknown) {
  const answer = await send?.(pack(question) as BodyInit);

  if (!answer?.ok) {
    throw new Error(`No voice: ${answer?.status ?? 'not connected'}`);
  }

  return unpack(Buffer.from(await answer.arrayBuffer()));
}
