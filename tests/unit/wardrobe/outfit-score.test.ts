import { expect, it } from 'vitest';
import { OCCASIONS } from '../../../domain/clothes/occasions.ts';
import { forEachCombination, getCandidates } from '../../../domain/outfits/candidates.ts';
import type { OutfitContext } from '../../../domain/outfits/context.ts';
import { scoreOutfit } from '../../../domain/outfits/score.ts';
import type { Look } from '../../../domain/types.ts';
import { aPerson, SAMPLE_CLOTHES } from '../../fixtures/profile.ts';
import { NOW } from '../../fixtures/wardrobe.ts';

const LOVES_EVERY_COLOUR: Look['tones'] = Object.fromEntries(
  ['navy', 'blue', 'white', 'black', 'grey', 'brown', 'beige', 'green', 'red'].map(tone => [
    tone,
    1,
  ]),
);

const PEOPLE = [undefined, aPerson({ look: { tones: LOVES_EVERY_COLOUR, eyes: '#6f8fae' } })];

const SITUATIONS: OutfitContext[] = OCCASIONS.flatMap(occ =>
  [3, 15, 26].flatMap(temp =>
    PEOPLE.map(person => ({ occ, temp, rain: temp < 20, now: NOW, person })),
  ),
);

it('never gives up on an outfit that is as good as the best one so far', () => {
  const givenUp: string[] = [];

  for (const context of SITUATIONS) {
    const { top, bottom, full, shoes, mid, outer } = getCandidates(
      SAMPLE_CLOTHES,
      context,
      () => true,
      {},
    );

    const choices = {
      separates: [top, bottom] as [typeof top, typeof bottom],
      fulls: full,
      shoes,
      mids: [null, ...mid],
      outers: [null, ...outer],
    };

    forEachCombination(choices, outfit => {
      const score = scoreOutfit(outfit, context);
      if (scoreOutfit(outfit, context, score) !== score) {
        givenUp.push(`${context.occ} at ${context.temp}: ${score}`);
      }
    });
  }

  expect(givenUp).toEqual([]);
});
