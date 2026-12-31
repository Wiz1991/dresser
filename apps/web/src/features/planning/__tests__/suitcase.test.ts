import { expect, it } from 'vitest';
import { aState } from '../../../../../../tests/fixtures/state.ts';
import { anItem, aTrip, NOW } from '../../../../../../tests/fixtures/wardrobe.ts';
import { getSuitcase } from '../suitcase.ts';

const tee = anItem();
const lentTee = anItem({ name: 'Lent tee', status: 'away' });
const jeans = anItem({ type: 'jeans' });
const trainers = anItem({ type: 'sneaker' });
const items = [tee, lentTee, jeans, trainers];

const trip = aTrip({
  days: 1,
  temp: 20,
  packed: [lentTee.id, jeans.id],
  swaps: { 0: [lentTee.id, jeans.id, trainers.id] },
});

it('a ticked piece that is not here does not count as packed, and is named', () => {
  const suitcase = getSuitcase(aState({ now: NOW, items }), trip);

  expect(suitcase.tickedCount).toBe(1);
  expect([...suitcase.absentIds]).toEqual([lentTee.id]);
  expect(suitcase.notReady).toEqual([lentTee]);
});

it('a list of a trip that is over stays as it was', () => {
  const suitcase = getSuitcase(aState({ now: NOW, items }), { ...trip, state: 'done' });

  expect(suitcase.tickedCount).toBe(2);
});
