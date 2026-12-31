import type { Draft } from '@komoda/domain/types.ts';
import type { ModuleName } from '@komoda/server/features/index.ts';
import { afterEach } from 'vitest';
import { startFakeAI } from '../fakes/ai.ts';
import { startFakeShop } from '../fakes/shop.ts';
import { startDresser } from './dresser.ts';
import { withEnv } from './environment.ts';

const running: (() => unknown)[] = [];

afterEach(async () => {
  for (const stop of running.splice(0).reverse()) {
    await stop();
  }
});

export type Shopping = Awaited<ReturnType<typeof startShopping>>;

export async function startShopping(options: { modules?: ModuleName[] } = {}) {
  const ai = await startFakeAI();
  running.push(ai.close);
  const shop = await startFakeShop();
  running.push(shop.close);

  withEnv({
    DRESSER_ALLOW_PRIVATE_FETCH: 'only',
    ANTHROPIC_BASE_URL: ai.url,
    ANTHROPIC_API_KEY: undefined,
    ANTHROPIC_AUTH_TOKEN: undefined,
    MODELS_DIR: '/nonexistent/models',
  });

  const dresser = await startDresser({
    modules: ['imports', 'capture', ...(options.modules ?? [])],
    jobs: true,
  });

  running.push(dresser.close);

  return {
    ...dresser,
    ai,
    shop,
    useAI: () => withEnv({ ANTHROPIC_API_KEY: 'fake' }),
    drafts: async (): Promise<Draft[]> => {
      await dresser.jobsDone();
      return (await dresser.state()).drafts;
    },
  };
}
