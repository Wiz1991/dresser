import type { Look } from '../../../../domain/types.ts';
import { useApp } from '../../lib/store.tsx';

type LookChanges = { [Part in keyof Look]?: Look[Part] | null };

export function useLook() {
  const { state, submitChange } = useApp();
  const save = (look: LookChanges, text = 'Saved') =>
    submitChange('PATCH', '/api/settings', { look }, text);

  return { look: state.settings.look, save };
}
