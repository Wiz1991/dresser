import { useState } from 'react';
import { getStatusAfterWearing } from '../../../../domain/clothes/cloth.ts';
import { getWardrobeDay } from '../../../../domain/time.ts';
import type { Item, Outing } from '../../../../domain/types.ts';
import { useApp } from '../../lib/store.tsx';

export type Destination = 'worn' | 'basket';
type Feeling = 'cold' | 'warm';

export function listToPutAway(outing: Outing, day: Outing[]): string[] {
  const isLater = (other: Outing) =>
    other.at > outing.at && getWardrobeDay(other.at) === getWardrobeDay(outing.at);
  const wornLater = new Set(day.filter(isLater).flatMap(other => other.ids));
  return outing.ids.filter(id => !outing.did[id] && !wornLater.has(id));
}

const getUsualDestination = (item: Item): Destination =>
  getStatusAfterWearing(item) === 'laundry' ? 'basket' : 'worn';

export function useSorting(outing: Outing, onSaved: () => void) {
  const { state, submitChange, getItem } = useApp();
  const [changed, setChanged] = useState<Record<string, Destination>>({});
  const [feeling, setFeeling] = useState<Feeling | ''>('');
  const [isBusy, setIsBusy] = useState(false);

  const choose = (item: Item, destination: Destination) =>
    setChanged(({ [item.id]: _, ...others }) =>
      destination === getUsualDestination(item) ? others : { ...others, [item.id]: destination },
    );

  const save = async () => {
    setIsBusy(true);
    const body = { outing: outing.id, to: changed, ...(feeling && { feel: feeling }) };

    if (await submitChange('POST', '/api/return', body, outing.end ? 'Put away' : 'At home')) {
      onSaved();
    } else {
      setIsBusy(false);
    }
  };

  return {
    items: listToPutAway(outing, state.day)
      .map(getItem)
      .filter(item => !!item),
    getDestination: (item: Item) => changed[item.id] ?? getUsualDestination(item),
    choose,
    feeling,
    toggleFeeling: (value: Feeling) => setFeeling(feeling === value ? '' : value),
    isBusy,
    save,
  };
}
