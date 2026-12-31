import type { ChatAsk, ChatCard, ChatDone, ChatMessage } from '@komoda/domain/types.ts';
import { type Call, type Say, startFakeAI } from '../fakes/ai.ts';
import { startFakeWeather } from '../fakes/weather.ts';
import { setClock } from './december.ts';
import { withEnv } from './environment.ts';
import { NOW } from './wardrobe.ts';

const NO_MODEL = {
  ANTHROPIC_API_KEY: undefined,
  OPENAI_API_KEY: undefined,
  GEMINI_API_KEY: undefined,
  OPENROUTER_API_KEY: undefined,
  AI_PROVIDER: undefined,
  AI_MODEL: undefined,
  AI_BASE_URL: undefined,
  ALLOWED_EMAILS: undefined,
};

export async function startAssistantServices() {
  const weather = await startFakeWeather();
  const ai = await startFakeAI();

  return {
    ai,
    sky: weather.sky,
    prepare: () => {
      withEnv({
        ...NO_MODEL,
        ...ai.env,
        OPEN_METEO_BASE_URL: weather.url,
        GEOCODE_BASE_URL: weather.url,
      });

      setClock(NOW);
      ai.calls.length = 0;
      ai.odd.length = 0;
      ai.seen.length = 0;
      ai.slow = 0;
      Object.assign(weather.sky, { temp: 14, rain: 0, past: 15, pastRain: 0, down: false });
    },
    script: (step: (call: Call) => Say | string) => {
      ai.answers.chat = step;
    },
    usesThenSays: (tools: ToolUse[], words: string) => {
      ai.answers.chat = (call: Call) => (call.results.length ? words : { use: tools });
    },
    close: async () => {
      await weather.close();
      await ai.close();
    },
  };
}

export type AssistantServices = Awaited<ReturnType<typeof startAssistantServices>>;

interface ToolUse {
  name: string;
  input: unknown;
}

interface Chunk {
  type: string;
  [detail: string]: any;
}

interface FullReply {
  status: number;
  code?: string;
  raw: string;
  chunks: Chunk[];
  text: string;
  steps: string[];
  cards: ChatCard[];
  done?: ChatDone;
  ask?: ChatAsk;
  error: string;
}

export const chunksIn = (raw: string): Chunk[] =>
  raw
    .split('\n\n')
    .filter(line => line.startsWith('data: {'))
    .map(line => JSON.parse(line.slice('data: '.length)));

interface Speaker {
  post: (url: string, body?: unknown) => Promise<{ status: number; body: any; text?: string }>;
}

export async function converse(
  speaker: Speaker,
  text: string,
  more: { about?: string; spoken?: boolean } = {},
): Promise<FullReply> {
  const response = await speaker.post('/api/chat', { text, ...more });
  const { body } = response;
  const raw = response.text ?? (typeof body === 'string' ? body : JSON.stringify(body));
  const chunks = response.status === 200 ? chunksIn(raw) : [];
  const getData = (type: string) => chunks.filter(one => one.type === type).map(one => one.data);

  return {
    status: response.status,
    code: body?.code,
    raw,
    chunks,
    text: chunks.flatMap(one => (one.type === 'text-delta' ? [one.delta] : [])).join(''),
    steps: getData('data-step').map(step => step.text),
    cards: getData('data-card'),
    done: getData('data-done')[0],
    ask: getData('data-ask')[0],
    error: chunks.find(one => one.type === 'error')?.errorText ?? '',
  };
}

export const doneIn = (message: ChatMessage): ChatDone => {
  const part = message.parts.find(one => one.type === 'data-done');
  if (part?.type !== 'data-done') {
    throw new Error('Nothing was done in this message');
  }

  return part.data;
};
