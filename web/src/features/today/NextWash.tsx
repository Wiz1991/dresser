import { type ReactNode, useMemo } from 'react';
import type { Planned } from '../../../../domain/planning/planned-use.ts';
import type { Item, State } from '../../../../domain/types.ts';
import { GarmentPile } from '../../components/outfit/GarmentPile.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Icon, type IconName } from '../../components/ui/Icon.tsx';
import { useApp } from '../../lib/store.tsx';
import { formatCount } from '../../lib/words.ts';
import { isInMachine } from '../laundry/laundry-entries.ts';
import {
  findDeadlines,
  type Load,
  listRuns,
  type Run,
  sortIntoLoads,
  startLoad,
} from '../laundry/loads.ts';
import { describeRun } from '../laundry/run-text.ts';
import { useLaundryActions } from '../laundry/use-laundry-actions.ts';
import { LoadDeadline } from '../planning/LoadDeadline.tsx';
import { LoadSettings } from '../planning/LoadSettings.tsx';
import { getStartIcon, getStartWord } from '../planning/load-words.ts';
import { NextLinkName, NextRow, QuietRow } from './NextRow.tsx';

export function NextWash({ coming }: { coming: Planned[] }) {
  const { state } = useApp();
  const deadlines = useMemo(() => findDeadlines(state, coming), [state, coming]);

  const urgent = useMemo(
    () => sortIntoLoads(state, deadlines).find(load => load.due),
    [state, deadlines],
  );

  const runs = useMemo(() => listRuns(state), [state]);
  const inMachine = runs.find(blocksMachine);
  const needsMachine = !!urgent && urgent.w.k !== 'clean' && urgent.w.k !== 'wipe';

  const row = useWashRow({
    urgent: inMachine && needsMachine ? undefined : urgent,
    run: inMachine ?? runs[0],
  });
  if (!row) {
    return <QuietRow href="#laundry" name="Laundry" line={describeQuietLaundry(state)} />;
  }

  return (
    <li className="py-4">
      <NextRow
        words={
          <a href={`#laundry-${row.id}`} className="group block no-underline">
            <NextLinkName>{row.name}</NextLinkName>
            {row.lines}
          </a>
        }
        picture={<GarmentPile items={row.items} className="h-20 w-21" max={2} />}
      >
        <Button variant="outline" aria-label={`${row.action}, ${row.name}`} onClick={row.onAction}>
          <Icon name={row.icon} />
          {row.action}
        </Button>
      </NextRow>
    </li>
  );
}

function describeQuietLaundry({ items }: State) {
  const waiting = items.filter(({ status }) => status === 'basket').length;
  return waiting ? `${formatCount(waiting, 'item')} to wash, no rush` : 'Nothing to wash';
}

const isAtCleaner = (run: Run) => run.w.k === 'clean';
const blocksMachine = (run: Run) => isInMachine(run) && !isAtCleaner(run);

interface WashRow {
  id: string;
  name: string;
  lines: ReactNode;
  items: Item[];
  icon: IconName;
  action: string;
  onAction: () => void;
}

function useWashRow({ urgent, run }: { urgent?: Load; run?: Run }): WashRow | null {
  const { state, submitChange } = useApp();
  const { emptyMachine, putAway } = useLaundryActions();

  if (urgent) {
    const { w: load, due } = urgent;

    return {
      id: load.id,
      name: load.name,
      lines: (
        <>
          <LoadSettings load={load} />
          <LoadDeadline load={load} by={due!.by} reason={due!.for} />
        </>
      ),
      items: load.items,
      icon: getStartIcon(load.k),
      action: getStartWord(load.k),
      onAction: () => startLoad(submitChange, load),
    };
  }

  if (!run) {
    return null;
  }

  const canEmpty = blocksMachine(run);
  const finishWord = isAtCleaner(run) ? 'Picked up' : 'Put away';

  return {
    id: run.id,
    name: run.name,
    lines: describeRun(run, state),
    items: run.items,
    icon: 'ok',
    action: canEmpty ? 'Emptied' : finishWord,
    onAction: () => (canEmpty ? emptyMachine(run.id) : putAway(run.items)),
  };
}
