import type { Item } from '../../../../domain/types.ts';
import { useApp } from '../../lib/store.tsx';
import { getShortCareText, getStatusText } from '../../lib/words.ts';
import { describeWear } from './looks.ts';
import { useWornToday } from './use-worn-today.ts';

/** Said by the wear count already, or the normal case. */
const NOT_WORTH_SAYING = ['Clean', 'Worn'];

export function PieceFacts({ item }: { item: Item }) {
  const { state: state } = useApp();
  const status = useWornToday(item) ? 'Wearing' : getStatusText(item, state.settings);
  return (
    <div className="text-sm [&_p]:min-h-6">
      <p>{[item.brand || item.colour, item.size].filter(Boolean).join(', ')}</p>
      <p>{getShortCareText(item)}</p>
      <p className="text-muted-foreground">{describeWear(item)}</p>
      {status && !NOT_WORTH_SAYING.includes(status) && <p>{status}</p>}
    </div>
  );
}
