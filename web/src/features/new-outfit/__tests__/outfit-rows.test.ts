import { describe, expect, it } from 'vitest';
import { getOutfitContext } from '../../../../../domain/planning/weather.ts';
import { createSampleWardrobe } from '../../../../../domain/sample.ts';
import { aState } from '../../../../../tests/fixtures/state.ts';
import {
  chooseFrom,
  isWhole,
  listChosen,
  listRowItems,
  ROWS,
  shuffleRows,
} from '../outfit-rows.ts';

const NOW = new Date(2026, 11, 29, 10).getTime();
const { items } = createSampleWardrobe(NOW);
const context = getOutfitContext(aState({ now: NOW, items }), 'casual');
const findRow = (name: string) => ROWS.find(row => row.name === name)!;
const findItem = (id: string) => items.find(item => item.id === id)!;

describe('the rows of a new outfit', () => {
  it('hold every piece of their kind but the clothes for at home', () => {
    const trousers = listRowItems(findRow('bottom'), items, context);

    expect(trousers.length).toBeGreaterThan(2);
    expect(trousers.every(item => !item.home)).toBe(true);
  });

  it('make an outfit once there is something on top and below', () => {
    const jeans = findItem('s14');
    const tee = findItem('s1');

    expect(isWhole({ bottom: jeans })).toBe(false);
    expect(isWhole({ bottom: jeans, top: tee })).toBe(true);
    expect(listChosen({ bottom: jeans, top: tee })).toEqual([tee, jeans]);
  });

  it('leave the trousers out under a dress', () => {
    const dress = { ...findItem('s1'), id: 'dress', type: 'dress' as const };

    expect(listChosen({ top: dress, bottom: findItem('s14') })).toEqual([dress]);
  });
});

describe('shuffling', () => {
  const chosen = chooseFrom({ top: findItem('s1'), bottom: findItem('s14') });

  it('gives another whole outfit of the same pieces', () => {
    const next = shuffleRows({ items, context, chosen, locked: [], random: () => 0 })!;

    expect(isWhole(next)).toBe(true);
    expect(listChosen(next)).not.toEqual(listChosen(chosen));
    expect(listChosen(next).every(item => items.includes(item))).toBe(true);
  });

  it('keeps what is locked, also a row that is left empty', () => {
    for (const random of [() => 0, () => 0.5, () => 0.99]) {
      const next = shuffleRows({ items, context, chosen, locked: ['bottom', 'outer'], random })!;

      expect(next.bottom).toBe(findItem('s14'));
      expect(next.outer).toBeUndefined();
    }
  });
});
