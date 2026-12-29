import { clsx } from 'clsx';
import { useState } from 'react';
import { getDryingText } from '../../../../domain/laundry/availability.ts';
import { getSetting } from '../../../../domain/laundry/wash-words.ts';
import { changeWash, type Wash } from '../../../../domain/laundry/washes.ts';
import { type Item } from '../../../../domain/types.ts';
import { GarmentPicture } from '../../components/GarmentPicture.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Checkbox } from '../../components/ui/checkbox.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { SHEET_FOOTER, Sheet } from '../../components/ui/Sheet.tsx';
import { useApp } from '../../lib/store.tsx';
import { formatSoon } from '../../lib/words.ts';
import type { Due } from '../laundry/loads.ts';
import { startLoad } from '../laundry/loads.ts';
import { MachineSettings } from '../laundry/MachineSettings.tsx';
import { TICK_BOX } from '../planning/control-classes.ts';
import { LoadDeadline } from '../planning/LoadDeadline.tsx';
import { getStartIcon, getStartWord } from '../planning/load-words.ts';
import { isDueSoon } from '../planning/plan-words.ts';
import { AfterWash } from './AfterWash.tsx';
import { LoadPart, LoadStep, LoadWarning } from './LoadStep.tsx';

function useLoadChoice(load: Wash, due: Map<string, Due>, close: () => void) {
  const { state, submitChange } = useApp();
  const [leftOutIds, setLeftOutIds] = useState<string[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const now = Date.now();
  const items = load.items.filter(item => !leftOutIds.includes(item.id));
  const wash = leftOutIds.length ? changeWash(load, items, state.machine, state.settings) : load;
  const [firstDue] = items
    .flatMap(item => due.get(item.id) ?? [])
    .sort((one, other) => one.by - other.by);

  const washing = items.map(
    (item): Item => ({
      ...item,
      status: 'washing',
      washAt: now,
      washMin: wash.set?.programme.minutes,
    }),
  );

  const start = async () => {
    setIsBusy(true);

    if (await startLoad(submitChange, wash)) {
      close();
    } else {
      setIsBusy(false);
    }
  };

  return {
    now,
    items,
    wash,
    firstDue,
    readyText: getDryingText(washing, now, state.settings),
    isBusy,
    start,
    isIn: (item: Item) => !leftOutIds.includes(item.id),
    setIsIn: (item: Item, isIn: boolean) =>
      setLeftOutIds(isIn ? leftOutIds.filter(id => id !== item.id) : [...leftOutIds, item.id]),
    leaveOut: (some: Item[]) => setLeftOutIds([...leftOutIds, ...some.map(item => item.id)]),
  };
}

type LoadChoice = ReturnType<typeof useLoadChoice>;

const roundKilos = (kilos: number) => String(Math.round(kilos * 10) / 10);

function describeWeight({ kg, set }: Wash) {
  const limit = set?.max;
  if (!limit) {
    return undefined;
  }

  const isTooFull = kg > limit + 0.01;
  return `${roundKilos(kg)} of ${roundKilos(limit)} kg${isTooFull ? ', too full' : ''}`;
}

interface PutInStepProps {
  load: Wash;
  due: Map<string, Due>;
  choice: LoadChoice;
}

function PutInStep({ load, due, choice }: PutInStepProps) {
  const { wash, items, now, isIn, setIsIn, leaveOut } = choice;

  const describe = (item: Item) => {
    if (wash.because?.id === item.id) {
      return `Max ${wash.temp}°`;
    }

    const deadline = due.get(item.id);
    return deadline ? `By ${formatSoon(deadline.by)}` : item.colour;
  };

  const isUrgent = (item: Item) => {
    const deadline = due.get(item.id);
    return !!deadline && isDueSoon(deadline.by, now);
  };

  const renderLeaveOut = (some: Item[]) =>
    some.length < items.length && (
      <Button variant="outline" size="lg" onClick={() => leaveOut(some)}>
        Leave out
      </Button>
    );

  return (
    <LoadStep
      icon="basket"
      title={wash.k === 'clean' ? 'Drop off' : 'Put in'}
      note={items.length > 0 ? describeWeight(wash) : undefined}
    >
      <ul className="grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-4 md:grid-cols-3">
        {load.items.map(item => (
          <TickedGarment
            key={item.id}
            item={item}
            isIn={isIn(item)}
            onChange={value => setIsIn(item, value)}
            note={describe(item)}
            isUrgent={isUrgent(item)}
          />
        ))}
      </ul>
      {wash.dye.length > 0 && (
        <LoadWarning items={wash.dye} button={renderLeaveOut(wash.dye)}>
          Colours may run
        </LoadWarning>
      )}
      {!!wash.cls && wash.blind.length > 0 && (
        <LoadWarning items={wash.blind} button={renderLeaveOut(wash.blind)}>
          No care label
        </LoadWarning>
      )}
    </LoadStep>
  );
}

const TICK_ON_PHOTO =
  'absolute! top-1.5 left-1.5 border-foreground! bg-background! data-checked:bg-foreground! data-checked:text-background!';

interface TickedGarmentProps {
  item: Item;
  isIn: boolean;
  onChange: (isIn: boolean) => void;
  note?: string;
  isUrgent: boolean;
}

const TickedGarment = ({ item, isIn, onChange, note, isUrgent }: TickedGarmentProps) => (
  <li className="min-w-0">
    <label className="block cursor-pointer">
      <span className="relative block aspect-[4/5] bg-tile">
        <GarmentPicture
          item={item}
          width={240}
          alt=""
          isTile
          className={isIn ? undefined : 'opacity-40'}
        />
        <Checkbox
          className={`${TICK_BOX} ${TICK_ON_PHOTO}`}
          checked={isIn}
          onCheckedChange={value => onChange(!!value)}
        />
      </span>
      <span dir="auto" className="mt-1 block truncate text-base font-normal">
        {item.name}
      </span>
    </label>
    <span
      className={clsx(
        'block truncate text-sm',
        isUrgent ? 'text-destructive' : 'text-muted-foreground',
      )}
    >
      {isIn ? note : 'Stays'}
    </span>
  </li>
);

interface WallLoadSheetProps {
  load: Wash;
  due: Map<string, Due>;
  close: () => void;
}

export function WallLoadSheet({ load, due, close }: WallLoadSheetProps) {
  const choice = useLoadChoice(load, due, close);
  const { wash, items, firstDue } = choice;

  return (
    <Sheet title={load.name} close={close} isWide>
      {firstDue && (
        <p className="-mt-4">
          <LoadDeadline load={wash} by={firstDue.by} reason={firstDue.for} isBig />
        </p>
      )}
      <div className="grid content-start gap-5 md:grid-cols-2 md:gap-x-10">
        <div className="grid content-start gap-5">
          <PutInStep load={load} due={due} choice={choice} />
          {items.length > 0 && <PrepareStep choice={choice} />}
          <DetergentStep wash={wash} />
        </div>
        <div className="grid content-start gap-5">
          {wash.k !== 'clean' && <SelectStep wash={wash} />}
          <AfterWash wash={wash} />
        </div>
      </div>
      <StartBar choice={choice} />
    </Sheet>
  );
}

function PrepareStep({ choice: { wash, items } }: { choice: LoadChoice }) {
  const tips = wash.tips.filter(tip => tip.ids);
  if (!tips.length) {
    return null;
  }

  return (
    <LoadStep icon="hand" title="Prepare">
      {tips.map(tip => (
        <LoadPart
          key={tip.text}
          title={tip.text}
          items={items.filter(item => tip.ids?.includes(item.id))}
        />
      ))}
    </LoadStep>
  );
}

function DetergentStep({ wash }: { wash: Wash }) {
  const { state } = useApp();

  if (!wash.detergent) {
    return null;
  }

  const drawer = wash.set && state.machine?.drawer.main;
  const options = wash.tips.filter(tip => !tip.ids).map(tip => tip.text);

  return (
    <LoadStep icon="soap" title="Detergent" note={drawer && `Drawer ${drawer}`}>
      <p className="text-lg">
        {[wash.detergent, ...options].map(line => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </p>
    </LoadStep>
  );
}

function SelectStep({ wash }: { wash: Wash }) {
  const alternative = wash.also ?? wash.both;

  return (
    <LoadStep icon="washing" title="Select">
      <MachineSettings load={wash} isBig />
      {wash.none && <LoadWarning>{wash.none}</LoadWarning>}
      {alternative && (
        <p className="text-base text-muted-foreground">Or {getSetting(alternative).join(', ')}</p>
      )}
      {wash.check && <LoadWarning>Check in the manual</LoadWarning>}
    </LoadStep>
  );
}

const StartBar = ({
  choice: { wash, items, readyText, isBusy, start },
}: {
  choice: LoadChoice;
}) => (
  <div className={`${SHEET_FOOTER} flex-wrap`}>
    <p className="min-w-20 flex-1 text-base text-muted-foreground">
      {items.length > 0 && wash.k !== 'wipe' && readyText}
    </p>
    <Button
      size="lg"
      className="h-14! px-6 text-base"
      disabled={!items.length || isBusy}
      onClick={start}
    >
      <Icon name={getStartIcon(wash.k)} />
      {getStartWord(wash.k)}
    </Button>
  </div>
);
