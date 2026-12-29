import type { Item, State } from '../../../../domain/types.ts';
import { openFirstOutfit } from '../welcome/welcome-progress.ts';
import { canMakeOutfit, isStarting } from './places.ts';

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
