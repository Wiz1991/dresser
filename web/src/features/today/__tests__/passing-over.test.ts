import { beforeEach, describe, expect, it } from 'vitest';
import { getUpcomingOutfits } from '../../../../../domain/planning/timeline.ts';
import { createSampleWardrobe } from '../../../../../domain/sample.ts';
import { getWardrobeDay } from '../../../../../domain/time.ts';
import { onDay, TUESDAY } from '../../../../../tests/fixtures/clock.ts';
import { aState, someSettings } from '../../../../../tests/fixtures/state.ts';
import { getSuggestion } from '../suggestion.ts';
import { askAgain, startSession, updateSession, useStoredSession } from '../suggestion-session.ts';
import { showAnotherOutfit, swapPiece } from '../use-suggestion.ts';

const now = onDay(TUESDAY, 8);
const { settings, ...clothesAndPlans } = createSampleWardrobe(now);
const state = aState({ now, ...clothesAndPlans, settings: someSettings(settings) });

const suggest = () => {
  const session = useStoredSession.getState();
  return { ...getSuggestion(state, getUpcomingOutfits(state), session), session };
};

const getPassed = () => useStoredSession.getState().passed;

beforeEach(() => updateSession(startSession(getWardrobeDay(now))));

describe('pieces that are passed over', () => {
  it('are those of an outfit when another one is asked for', () => {
    const suggestion = suggest();

    showAnotherOutfit(suggestion);

    expect(getPassed().sort()).toEqual(
      Object.values(suggestion.outfit!)
        .map(item => item.id)
        .sort(),
    );
  });

  it('are the one that is swapped, but not when it has to be washed first', () => {
    const suggestion = suggest();
    const { bottom } = suggestion.outfit!;

    swapPiece({ ...suggestion, needs: [bottom!] }, 'bottom', null);
    expect(getPassed()).toEqual([]);

    swapPiece(suggestion, 'bottom', null);
    expect(getPassed()).toEqual([bottom!.id]);
  });

  it('are forgotten when another style is asked for', () => {
    showAnotherOutfit(suggest());

    askAgain({ occ: 'smart' });

    expect(getPassed()).toEqual([]);
  });
});
