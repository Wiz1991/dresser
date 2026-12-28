import { getWashStart } from '../../../../domain/laundry/wash-time.ts';
import type { Wash } from '../../../../domain/laundry/washes.ts';
import { cn } from '../../lib/cn.ts';
import { useApp } from '../../lib/store.tsx';
import { formatFullDate, formatSoon } from '../../lib/words.ts';
import { isDueSoon } from './plan-words.ts';

interface LoadDeadlineProps {
  load: Pick<Wash, 'k'>;
  by?: number;
  /** The plan or trip that needs it. */
  reason?: string;
  isBig?: boolean;
}

/** "Wash tomorrow", "Wash Thu 24 Dec". */
const nameWashDay = (day: string) => `Wash ${/^To/.test(day) ? day.toLowerCase() : day}`;

/** By when a load has to start, or the wash day for it: "By Thu 16:00", "Wash tomorrow". Red when it is time. */
export function LoadDeadline({ load, by: deadline, reason, isBig }: LoadDeadlineProps) {
  const { state: state } = useApp();
  const now = Date.now();
  if (deadline === undefined || deadline === Infinity) {
    return null;
  }
  const isWashed = load.k !== 'clean' && load.k !== 'wipe';
  const washDay = isWashed ? getWashStart(deadline, now, state.settings.washDays) : undefined;
  const isEarlierDay =
    washDay !== undefined && formatFullDate(washDay) !== formatFullDate(deadline);
  const isUrgent = isDueSoon(deadline, now) || (washDay !== undefined && washDay <= now);
  return (
    <span
      className={cn(
        'line-clamp-2',
        isBig ? 'text-base' : 'text-[13px]',
        isUrgent ? 'text-destructive' : 'text-muted-foreground',
      )}
    >
      {isEarlierDay ? nameWashDay(formatFullDate(washDay)) : `By ${formatSoon(deadline)}`}
      {reason && ` for ${reason}`}
    </span>
  );
}
