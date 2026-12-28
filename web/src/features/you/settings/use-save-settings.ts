import { useApp } from '../../../lib/store.tsx';
import type { SettingsPatch } from './setting-types.ts';

/** Every choice is saved as it is made. */
export function useSaveSettings() {
  const { submitChange } = useApp();
  return (patch: SettingsPatch, message = 'Saved') =>
    submitChange('PATCH', '/api/settings', patch, message);
}
