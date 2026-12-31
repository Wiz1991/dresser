import { env } from 'cloudflare:workers';

interface Sentence {
  text: string;
  language: string;
}

const LIMIT = 30_000;

let line: Promise<unknown> = Promise.resolve();

export const hasReadingVoice = () => !!env.VOICE;

export function wakeReadingVoice() {
  askVoice({ method: 'GET' })?.catch(() => {});
}

export function readOut(sentence: Sentence, isWanted: () => boolean): Promise<Buffer | null> {
  const sound = line.then(() => (isWanted() ? speak(sentence) : null));
  line = sound.catch(() => {});
  return sound;
}

async function speak(sentence: Sentence) {
  const answer = await askVoice({
    method: 'POST',
    body: JSON.stringify(sentence),
    signal: AbortSignal.timeout(LIMIT),
  });

  if (!answer?.ok) {
    throw new Error(`The voice answered ${answer?.status ?? 'nothing'}`);
  }

  return Buffer.from(await answer.arrayBuffer());
}

const askVoice = (request: RequestInit) =>
  env.VOICE?.getByName('voice').fetch('http://voice/', request);
