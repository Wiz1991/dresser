import { useSyncExternalStore } from 'react';
import { useAssistant } from '../features/assistant/assistant-store.ts';

const TWO_COLUMNS = '(min-width: 64rem)';
const TWO_COLUMNS_AND_ASSISTANT = '(min-width: 92.5rem)';

export function useWide(): boolean {
  const { takesRoom } = useAssistant();
  const query = matchMedia(takesRoom ? TWO_COLUMNS_AND_ASSISTANT : TWO_COLUMNS);

  const subscribe = (update: () => void) => {
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  };

  return useSyncExternalStore(subscribe, () => query.matches);
}
