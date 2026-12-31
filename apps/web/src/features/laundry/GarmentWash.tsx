import { formatSetting, getDryingSteps } from '@komoda/domain/laundry/wash-words.ts';
import { sortIntoWashes } from '@komoda/domain/laundry/washes.ts';
import type { Item } from '@komoda/domain/types.ts';
import { Icon } from '../../components/ui/Icon.tsx';
import { useApp } from '../../lib/store.tsx';

export function GarmentWash({ item }: { item: Item }) {
  const { state } = useApp();
  if (!state.machine?.programmes.length) {
    return null;
  }

  const wash = sortIntoWashes([item], state.machine, state.settings)[0];
  if (!wash || (!wash.set && !wash.none)) {
    return null;
  }

  return (
    <p className="flex items-center gap-3 text-sm">
      <span className="grid w-7 place-items-center">
        <Icon name="washing" size={20} />
      </span>
      <span>
        {wash.none ? wash.none : formatSetting(wash)}
        {wash.set && wash.tumble.length > 0 && (
          <span className="block text-muted-foreground">{getDryingSteps(wash).join(' · ')}</span>
        )}
      </span>
    </p>
  );
}
