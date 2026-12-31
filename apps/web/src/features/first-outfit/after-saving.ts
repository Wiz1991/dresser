import type { Item, State } from '@komoda/domain/types.ts';
import { openFirstOutfit } from '../welcome/welcome-progress.ts';
import { canMakeOutfit, isStarting } from './pick-outfit.ts';

export function findPlaceAfterSaving(state: State, saved: Item[]) {
  if (!isStarting(state)) {
    return undefined;
  }
  if (!canMakeOutfit([...state.items, ...saved])) {
    return 'today';
  }

  openFirstOutfit(state.who ?? '');
  return 'welcome';
}
