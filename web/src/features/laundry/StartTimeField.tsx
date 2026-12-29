import { useState } from 'react';
import { DAY, getLocalDate, HOUR } from '../../../../domain/time.ts';
import { Input } from '../../components/ui/input.tsx';
import { ChoiceSelect } from '../../components/ui/select.tsx';
import { toTimeValue } from '../planning/plan-words.ts';
import { Fact } from './WashFacts.tsx';

const MINUTE = 6e4;
const AT_TIME = 'at';

const CHOICES: [value: string, text: string][] = [
  ['0', 'Now'],
  ['30', '30 min ago'],
  ['60', '1 h ago'],
  ['120', '2 h ago'],
  ['240', '4 h ago'],
  [AT_TIME, 'Set time'],
];

function findLastTime(clock: string) {
  const [hours, minutes] = clock.split(':').map(Number);
  const today = getLocalDate(Date.now()).setHours(hours || 0, minutes || 0, 0, 0);
  return today > Date.now() ? today - DAY : today;
}

export function useStartTime() {
  const [choice, setChoice] = useState('0');
  const [clock, setClock] = useState(() => toTimeValue(Date.now() - HOUR));
  const getStartedAt = () =>
    choice === AT_TIME ? findLastTime(clock) : Date.now() - Number(choice) * MINUTE;

  const countMinutesAgo = () => {
    const minutes = Math.round((Date.now() - getStartedAt()) / MINUTE);
    return Math.min(DAY / MINUTE, Math.max(0, minutes));
  };

  return { choice, setChoice, clock, setClock, getStartedAt, countMinutesAgo };
}

export const StartTimeField = ({
  startTime: { choice, setChoice, clock, setClock },
}: {
  startTime: ReturnType<typeof useStartTime>;
}) => (
  <Fact name="Started" isSmall>
    <span className="flex items-center gap-2">
      {choice === AT_TIME && (
        <Input
          type="time"
          aria-label="Start time"
          className="h-11! w-28"
          value={clock}
          onChange={event => event.target.value && setClock(event.target.value)}
        />
      )}
      <ChoiceSelect
        aria-label="Started"
        className="h-11! border-0 bg-transparent! pr-0 text-[15px]"
        align="end"
        value={choice}
        onChange={setChoice}
        options={CHOICES}
      />
    </span>
  </Fact>
);
