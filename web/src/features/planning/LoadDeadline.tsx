import { getWashStart } from '../../../../domain/laundry/wash-time.ts';
import type { Wash } from '../../../../domain/laundry/washes.ts';
import { cn } from '../../lib/cn.ts';
import { useApp } from '../../lib/store.tsx';
import { formatFullDate, formatSoon } from '../../lib/words.ts';
import { isDueSoon } from './plan-words.ts';

interface LoadDeadlineProps {
  load: Pick<Wash, 'k'>;
  by?: number;
  reason?: string;
  isBig?: boolean;
}

const nameWashDay = (day: string) => `Wash ${/^To/.test(day) ? day.toLowerCase() : day}`;

export function LoadDeadline({ load, by: deadline, reason, isBig }: LoadDeadlineProps) {
  const { state } = useApp();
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
