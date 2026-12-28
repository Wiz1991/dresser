import { slot } from '../../../../domain/clothes/kinds.ts';
import { stylesOf } from '../../../../domain/outfits/style-match.ts';
import { answer } from '../../../../domain/outfits/suggest-outfit.ts';
import { availFor } from '../../../../domain/planning/timeline.ts';
import { ctxOf } from '../../../../domain/planning/weather.ts';
import type { ChatCard, Item, Occasion, State } from '../../../../domain/types.ts';

export type Look = Extract<ChatCard, { kind: 'looks' }>['looks'][number];

/** One good outfit with a piece for every style it can be worn in, or only for this one. */
export function looksWith(state: State, item: Item, onlyStyle?: string | null): Look[] {
  const styles = onlyStyle ? [onlyStyle as Occasion] : stylesOf(item);
  return styles.flatMap(style => {
    const { ready, wash } = answer(state.items, ctxOf(state, style), {
      n: 1,
      lock: { [slot(item)]: item },
      avail: availFor(state, state.now),
    });
    const outfit = ready[0] ?? wash?.outfit;
    return outfit ? [{ style, ids: outfit.ids }] : [];
  });
}
