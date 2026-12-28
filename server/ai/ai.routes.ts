// AI comes with the deployment. This says at the start what is set up, and forgets what earlier versions kept about it for each person.
import type { AppContext, FeatureModule } from '../context.ts';
import { getCurrentUserId } from '../current-user.ts';
import { getServiceName, logAbilities } from './abilities.ts';

/** What earlier versions kept, when each person had keys of their own. */
const OLD_VALUES = [
  'secret:anthropic',
  'secret:openai',
  'secret:gemini',
  'secret:openrouter',
  'secret:fal',
  'secret:fashn',
  'secret:other',
  'ai:health',
];
const OLD_INTEGRATIONS = ['claude', 'ai', 'images'];

export const aiRoutes: FeatureModule = context => {
  logAbilities(context.log);
  context.people.runForAll(() => forgetOldSettings(context));
  const services = JSON.stringify(getServiceName());
  context.people.runForAll(() => askAgainWhenMoved(context, services));
  context.app.get('/api/ai/where', async () => ({ data: getServiceName() }));
};

function forgetOldSettings({ store }: AppContext) {
  const settings = store.getValue<Record<string, unknown>>('settings') ?? {};
  const values = OLD_VALUES.filter(key => store.getValue(key));
  const integrations = OLD_INTEGRATIONS.filter(id => store.get('integration', id));
  const hasOldFields = 'models' in settings || 'prices' in settings;
  if (!values.length && !integrations.length && !hasOldFields) {
    return;
  }
  store.change(() => {
    for (const key of values) {
      store.setValue(key, null);
    }
    for (const id of integrations) {
      store.delete('integration', id);
    }
    const { models: _models, prices: _prices, ...rest } = settings;
    store.setValue('settings', rest);
  });
}

/** Somebody agreed to their photos going to one service. When this server uses another one now, they are asked again. */
function askAgainWhenMoved({ store, log }: AppContext, services: string) {
  const before = store.getValue<string>('ai:where');
  if (before === services) {
    return;
  }
  store.change(() => {
    if (before && store.getSettings().adultConfirmed) {
      store.setSettings({ adultConfirmed: false });
      log.info({ user: getCurrentUserId() }, 'asked again before photos go to another service');
    }
    store.setValue('ai:where', services);
  });
}
