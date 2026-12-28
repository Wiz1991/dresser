import { type Call, type Odd, type Say, type Service, startFakeAI } from '../fakes/ai.ts';
import { withEnv } from './environment.ts';

type ModelStep = Say & { toJSON?: () => unknown };

export const answers = (answer: unknown): ModelStep => ({
  say: JSON.stringify(answer),
  toJSON: () => answer,
});

export const uses = (name: string, input: unknown): ModelStep => ({ use: [{ name, input }] });

const NOTHING_SET_UP = {
  AI_PROVIDER: undefined,
  AI_MODEL: undefined,
  AI_BASE_URL: undefined,
  AI_API_KEY: undefined,
  ANTHROPIC_API_KEY: undefined,
  OPENAI_API_KEY: undefined,
  GEMINI_API_KEY: undefined,
  OPENROUTER_API_KEY: undefined,
};

export async function startAgentService(service: Service = 'anthropic') {
  const fake = await startFakeAI();
  withEnv({ ...NOTHING_SET_UP, ...fake.env });

  withEnv(
    service === 'other'
      ? { AI_BASE_URL: fake.home, AI_MODEL: 'llama-4' }
      : { [`${service.toUpperCase()}_API_KEY`]: 'fake' },
  );

  const sentTo = (what: string): Call[] => fake.calls.filter(call => call.what === what);

  return {
    fake,
    script: (what: string, ...steps: ModelStep[]) => {
      let next = 0;
      fake.answers[what] = () => steps[Math.min(next++, steps.length - 1)];
    },
    failNext: (...failures: Odd[]) => fake.odd.push(...failures),
    sentTo,
    close: fake.close,
  };
}

export type AgentService = Awaited<ReturnType<typeof startAgentService>>;
