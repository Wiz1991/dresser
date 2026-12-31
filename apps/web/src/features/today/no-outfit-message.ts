import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import { OCCASION_INFO } from '@komoda/domain/clothes/occasions.ts';
import { checkAvailability } from '@komoda/domain/laundry/availability.ts';
import { buildOutfits } from '@komoda/domain/outfits/build-outfits.ts';
import { getPieces } from '@komoda/domain/outfits/outfit.ts';
import type { Item, Slot, State } from '@komoda/domain/types.ts';
import type { DrawingName } from '../../components/Drawing.tsx';
import { findLoadMates } from '../laundry/loads.ts';
import type { Suggestion } from './suggestion.ts';

interface Reason {
  code:
    | 'no clothes'
    | 'nothing packed'
    | 'kind missing'
    | 'no match'
    | 'none for this'
    | 'none clean';
  title: string;
  drawing: DrawingName;
  toWash?: Item[];
  link?: [href: string, label: string];
}

const ADD_CLOTHES: Reason['link'] = ['#add', 'Add clothes'];
const SLOT_WORDS: Partial<Record<Slot, string>> = { top: 'top', bottom: 'bottoms', shoes: 'shoes' };
const joinSlots = (places: Slot[]) => places.map(place => SLOT_WORDS[place]!).join(' or ');

export function explainNothing(
  state: State,
  suggestion: Pick<Suggestion, 'items' | 'context' | 'answer' | 'locked' | 'trip'>,
  describeTime: (at: number) => string,
): Reason {
  const { items, context, answer, locked, trip } = suggestion;
  if (!items.length) {
    return { code: 'no clothes', title: 'No clothes yet', drawing: 'empty', link: ADD_CLOTHES };
  }

  const tripLink: Reason['link'] = trip ? [`#trip-${trip.id}`, 'Open trip'] : undefined;

  if (trip && !items.some(item => trip.packed.includes(item.id))) {
    return { code: 'nothing packed', title: 'Nothing packed', drawing: 'suitcase', link: tripLink };
  }

  const notOwned = answer.missing.filter(
    place => !items.some(item => getSlot(item) === place && !item.home),
  );

  if (notOwned.length) {
    return {
      code: 'kind missing',
      title: `No ${joinSlots(notOwned)} yet`,
      drawing: 'missing',
      link: ADD_CLOTHES,
    };
  }

  if (locked.length) {
    return { code: 'no match', title: 'No match', drawing: 'searched' };
  }

  if (answer.missing.length) {
    const occasion = OCCASION_INFO[context.occ].label.toLowerCase();

    return {
      code: 'none for this',
      title: `No ${joinSlots(answer.missing)} for ${occasion}`,
      drawing: 'searched',
      link: ADD_CLOTHES,
    };
  }

  return (
    explainWaiting(state, suggestion, describeTime) ?? {
      code: 'none clean',
      title: 'Nothing clean',
      drawing: 'all-worn',
      link: tripLink ?? ['#wardrobe', 'Wardrobe'],
    }
  );
}

function explainWaiting(
  state: State,
  { items, context }: Pick<Suggestion, 'items' | 'context'>,
  describeTime: (at: number) => string,
): Reason | null {
  const at = context.at ?? state.now;
  const available = new Map(
    items.map(item => [item.id, checkAvailability(item, at, state.now, state.settings)]),
  );
  const getAvailability = (item: Item) => available.get(item.id)!;
  const usable = (item: Item) => getAvailability(item).k !== 'no' || !!getAvailability(item).from;
  const [soonest] = buildOutfits(items, context, { n: 1, usable });
  if (!soonest) {
    return null;
  }

  const waiting = getPieces(soonest.o).filter(item => getAvailability(item).k !== 'yes');
  const inBasket = waiting.filter(item => item.status === 'basket');
  const readyAt = Math.max(...waiting.map(item => getAvailability(item).from ?? state.now));

  return {
    code: 'none clean',
    title: `Nothing clean until ${describeTime(readyAt)}`,
    drawing: 'all-worn',
    toWash: [...inBasket, ...findLoadMates(items, inBasket)],
  };
}
