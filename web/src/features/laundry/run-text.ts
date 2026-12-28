// When a wash that runs or dries is ready, in words.
import { getDryingText, getLocation } from '../../../../domain/laundry/availability.ts';
import type { State } from '../../../../domain/types.ts';
import { formatTimeOfDay } from '../../lib/words.ts';
import type { Run } from './loads.ts';

export const findRunEnd = (run: Run, state: State) =>
  Math.max(
    ...run.items.map(item => getLocation(item, state.now, state.settings).until ?? state.now),
  );

/** "Ready 16:20", "Finished", "Dry Fri morning", "Back Thu". */
export function describeRun(run: Run, state: State) {
  if (run.w.k === 'clean') {
    return getDryingText(run.items, state.now, state.settings);
  }
  if (run.k === 'washing') {
    return `Ready ${formatTimeOfDay(findRunEnd(run, state))}`;
  }
  return run.full ? 'Finished' : getDryingText(run.items, state.now, state.settings);
}
