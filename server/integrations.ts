import type { Integration } from '../domain/types.ts';
import type { AppContext } from './context.ts';

const HOUR = 36e5;

/** Record whether an outside service works, so Settings can show it. Only writes when something changed. */
export function setIntegrationStatus(
  { store }: AppContext,
  id: Integration['id'],
  state: Integration['state'],
  detail?: string,
) {
  const known = store.get('integration', id);
  const isSame = known?.state === state && known.detail === detail;
  if (isSame && Date.now() - (known.checked ?? 0) < HOUR) {
    return;
  }
  store.change(() => store.save('integration', { id, state, detail, checked: Date.now() }));
}
