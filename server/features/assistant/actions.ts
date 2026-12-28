// Doing things to garments because somebody said so: which ones are meant, asking when that is not certain, and the change itself in one step that can be undone. Everything the model wants done comes through here, so it cannot guess.

import { findItems } from '../../../domain/clothes/find-items.ts';
import { mentionsOnlyUnderwear } from '../../../domain/clothes/garment-words.ts';
import { createItem } from '../../../domain/clothes/item-from.ts';
import { getDressiness, getSlot } from '../../../domain/clothes/kinds.ts';
import { findStyle, OCCASION_INFO, OCCASIONS } from '../../../domain/clothes/occasions.ts';
import { getDay } from '../../../domain/day/day.ts';
import { setStainTag } from '../../../domain/laundry/stains.ts';
import { mustComeOff } from '../../../domain/outfits/outfit.ts';
import type { ChatPart, Item, State } from '../../../domain/types.ts';
import { type ChatDone, type Occasion } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { createId } from '../../database/store/id.ts';
import type { Store } from '../../database/store/store.ts';
import type { AssistantAction } from './actions/action.ts';
import { type ActionOfKind, type Fits } from './actions/action.ts';
import { type Choice, chooseGarment, type Piece } from './actions/choose-garment.ts';
import { nameDeed } from './actions/describe-action.ts';
import { getOutfitsWith, type Look } from './actions/outfits-with.ts';
import { getCurrentState, type Turn } from './turn.ts';

// The change itself, in one step that can be undone. Every garment has been chosen by now. Uses the same steps as the buttons on the screens.

type Change = Exclude<AssistantAction, { do: 'with' }>;

const NOT_WASHING = { washAt: undefined, washMin: undefined, load: undefined };

function carryOut({ store }: AppContext, action: Change, ids: string[]): Omit<ChatDone, 'at'> {
  const text = nameDeed(action);
  const items = ids.map(itemId => store.getOrFail('item', itemId));
  const { undo, data: shown } = store.change(() => change(store, action, items), text);
  return {
    id: createId('e'),
    text,
    undo,
    ...(action.do === 'delete' ? { was: items.map(drawable) } : { ids: shown }),
  };
}
/** Gives the ids to show under the answer. */
function change(store: Store, action: Change, items: Item[]): string[] {
  const ids = items.map(item => item.id);
  switch (action.do) {
    case 'wear':
      return action.home ? wearAtHome(store, action, items) : wearOutside(store, action, items);
    case 'put':
      put(store, action, ids);
      break;
    case 'away':
      putAway(store, action, items);
      break;
    case 'delete':
      remove(store, ids);
      break;
    case 'set':
      changeFacts(store, action, items);
      break;
  }
  return ids;
}

/* ---------- wearing ---------- */
/** Top and bottom, or a dress: they said the whole outfit. Anything less joins what is on. */
function isWholeOutfit(items: Item[]) {
  const slots = new Set(items.map(getSlot));
  return slots.has('full') || (slots.has('bottom') && (slots.has('top') || slots.has('mid')));
}
function wearAtHome(store: Store, action: ActionOfKind<'wear'>, items: Item[]): string[] {
  const day = getDay(store);
  const ids = items.map(item => item.id);
  if (isWholeOutfit(items) && !action.more) {
    day.home(ids);
  } else {
    ids.forEach(itemId => day.addHome(itemId));
  }
  return day.today().findLast(outing => outing.home && !outing.end)?.ids ?? ids;
}
const MOST_WORN = 12;
function wearOutside(store: Store, action: ActionOfKind<'wear'>, items: Item[]): string[] {
  const day = getDay(store);
  const now = day.current(day.today());
  const joins = now && (action.more || !isWholeOutfit(items));
  const worn = joins ? now.ids.flatMap(itemId => store.get('item', itemId) ?? []) : [];
  const ids = [...worn.filter(item => !items.some(added => mustComeOff(item, added))), ...items]
    .map(item => item.id)
    .slice(0, MOST_WORN);
  if (now && ids.length > items.length) {
    day.change(ids);
  } else {
    const style = action.style as Occasion;
    day.wear(ids, OCCASIONS.includes(style) ? style : nearestStyle(items));
  }
  return ids;
}
/** The style that is nearest to how dressy these are, when nobody said one. */
function nearestStyle(items: Item[]): Occasion {
  if (items.some(item => item.sport)) {
    return OCCASIONS.find(style => OCCASION_INFO[style].f < 1.5) ?? OCCASIONS[0];
  }
  const dressiness =
    items.reduce((sum, item) => sum + getDressiness(item), 0) / Math.max(1, items.length);
  const distance = (style: Occasion) => Math.abs(OCCASION_INFO[style].f - dressiness);
  return [...OCCASIONS].sort((one, other) => distance(one) - distance(other))[0];
}

/* ---------- where it goes ---------- */
function put(store: Store, { to }: ActionOfKind<'put'>, ids: string[]) {
  const day = getDay(store);
  for (const itemId of ids) {
    if (to === 'clean') {
      const item = store.getOrFail('item', itemId);
      day.save({
        ...item,
        status: 'ready',
        wears: 0,
        tags: setStainTag(item.tags),
        ...NOT_WASHING,
      });
    } else {
      day.piece(itemId, to);
    }
  }
}
function putAway(store: Store, { to }: ActionOfKind<'away'>, items: Item[]) {
  const day = getDay(store);
  for (const item of items) {
    day.save({ ...day.settle(item), status: to, ...NOT_WASHING });
  }
}
function remove(store: Store, ids: string[]) {
  for (const itemId of ids) {
    store.delete('item', itemId);
  }
  getDay(store).forget(new Set(ids));
}
/** Enough of a garment to draw it after it is gone. */
const drawable = (item: Item): Item => {
  const { id, type, name, brand, colour, hex, pattern, texture, size, photos, art } = item;
  const { created, updated } = item;
  const look = { id, type, name, brand, colour, hex, pattern, texture, size, photos };
  return createItem({ ...look, ...(art && { art }), created, updated });
};

/* ---------- what is known about it ---------- */
function changeFacts(store: Store, action: ActionOfKind<'set'>, items: Item[]) {
  const day = getDay(store);
  const style = action.style && findStyle(action.style);
  for (const item of items) {
    day.save({
      ...day.settle(item),
      tags: tagsAfter(item.tags, action),
      ...(action.home !== undefined && { home: action.home || undefined }),
      ...(action.name && { name: action.name.slice(0, 120) }),
      ...(action.size && { size: action.size.slice(0, 40) }),
      // what the person says is not overwritten by the next picture
      src: {
        ...item.src,
        ...(action.name && { name: 'you' as const }),
        ...(action.size && { size: 'you' as const }),
        ...(action.look && { look: 'you' as const }),
        ...(style && { styles: 'you' as const }),
      },
      ...(action.look && { look: action.look.slice(0, 300) }),
      ...((action.call || action.uncall) && { calls: callsAfter(item.calls, action) }),
      ...(style && { styles: [style] }),
      ...(action.note && {
        notes: [item.notes, action.note].filter(Boolean).join('\n').slice(0, 1000),
      }),
    });
  }
}
const FIT_TAGS: Record<Fits, string | null> = {
  good: null,
  snug: 'snug',
  small: 'too small',
  loose: 'loose',
  big: 'too big',
};
/** How it fits is a tag too, and there is only one of those. */
function tagsAfter(before: string[], { fits, tag, untag, stain }: ActionOfKind<'set'>): string[] {
  const tags = stain ? setStainTag(before, stain === 'none' ? null : stain) : before;
  const replaced: (string | null)[] = fits ? Object.values(FIT_TAGS) : [];
  const stored = tags.filter(known => !replaced.includes(known) && known !== untag);
  const fitTag = fits && FIT_TAGS[fits];
  if (fitTag) {
    stored.push(fitTag);
  }
  if (tag && !stored.includes(tag)) {
    stored.push(tag);
  }
  return stored.slice(0, 30);
}
const MOST_CALLS = 12;
/** What they call it from now on, the newest last. The same name is kept once. */
function callsAfter(calls: string[] = [], { call, uncall }: ActionOfKind<'set'>): string[] {
  const name = call?.replace(/\s+/g, ' ').trim().slice(0, 60);
  const gone = [name, uncall?.trim()].map(word => word?.toLowerCase());
  const others = calls.filter(known => !gone.includes(known.toLowerCase()));
  return [...others, ...(name ? [name] : [])].slice(-MOST_CALLS);
}

export type Outcome =
  | { did: string; items: Item[]; looks?: Look[] }
  | {
      /** What there is to choose from, in the order of the pictures. */
      asked: Item[];
    }
  | { missing: string[] }
  | {
      /** Nothing but socks and underwear, which are not kept here. */
      unkept: true;
    };

/** Does it when every garment is certain. Otherwise nothing happens yet: the candidates are shown as pictures, or it is said which one is not there. */
export function proposeAction(turn: Turn, requested: AssistantAction, said: Piece[]): Outcome {
  const pieces = said.filter(piece => !mentionsOnlyUnderwear(piece.words));
  if (said.length && !pieces.length) {
    return { unkept: true };
  }
  const now = getCurrentState(turn);
  const action = withPlace(turn, now, requested, pieces);
  const chosen = pieces.map(piece => ({
    words: piece.words,
    choice: chooseGarment(now, piece, action, turn.about),
  }));
  const missing = chosen.filter(({ choice }) => !choice).map(({ words }) => words);
  if (missing.length || !pieces.length) {
    return { missing };
  }
  const groups = chosen.map(({ words, choice }) => ({ words, choice: choice! }));
  const certain = groups.flatMap(({ choice }) => ('id' in choice ? [choice.id] : []));
  return certain.length === groups.length
    ? doIt(turn, now, action, [...new Set(certain)])
    : ask(turn, action, groups);
}

function doIt(turn: Turn, now: State, action: AssistantAction, ids: string[]): Outcome {
  const items = ids.map(itemId => now.items.find(item => item.id === itemId)!);
  if (action.do === 'with') {
    const looks = getOutfitsWith(now, items[0], action.style);
    if (looks.length) {
      turn.card({ kind: 'looks', id: createId('l'), looks });
    }
    return { did: 'Shown', items, looks };
  }
  turn.done(carryOut(turn.r, action, ids));
  return { did: nameDeed(action), items };
}

function ask(
  turn: Turn,
  action: AssistantAction,
  groups: { words: string; choice: Choice }[],
): Outcome {
  turn.ask(
    {
      id: createId('q'),
      text: nameDeed(action),
      state: 'open',
      groups: groups.map(({ words, choice }) =>
        'ids' in choice
          ? { words, ids: choice.ids }
          : { words, ids: [choice.id], chosen: choice.id },
      ),
    },
    action,
  );
  const candidates = groups.flatMap(({ choice }) => ('ids' in choice ? choice.ids : []));
  return { asked: candidates.flatMap(itemId => turn.r.store.get('item', itemId) ?? []) };
}

/** What a tap on the last picture leads to, as a part of the answer. */
export function completeAction(
  context: AppContext,
  action: AssistantAction,
  ids: string[],
): Exclude<ChatPart, { type: 'text' }> {
  if (action.do === 'with') {
    const now = context.store.getState('owner');
    const looks = getOutfitsWith(now, now.items.find(item => item.id === ids[0])!, action.style);
    const cardId = createId('l');
    return {
      type: 'data-card',
      id: 'data-card' + cardId,
      data: { kind: 'looks', id: cardId, looks },
    };
  }
  const done = carryOut(context, action, ids);
  return { type: 'data-done', id: 'data-done' + done.id, data: { ...done, at: Date.now() } };
}

/* ---------- at home or out ---------- */
/** Nobody said where. At home is the usual thing; somebody who is out, on a trip, or names good clothes is not. */
function withPlace(
  turn: Turn,
  now: State,
  action: AssistantAction,
  pieces: Piece[],
): AssistantAction {
  if (action.do !== 'wear' || action.home !== undefined) {
    return action;
  }
  const isAway = getDay(turn.r.store).away();
  return { ...action, home: !isAway && !now.wearing && looksLikeHome(now, pieces) };
}
const DRESSED_UP = 3.1;
/** What is worn at home stays for good, so in doubt it is not that. */
function looksLikeHome({ items, settings }: State, pieces: Piece[]): boolean {
  const likely = pieces.flatMap(piece => findItems(piece.words, items).hits[0]?.item ?? []);
  if (!likely.length || likely.some(item => item.home || settings.homeSet.includes(item.id))) {
    return true;
  }
  const dressiness = likely.reduce((sum, item) => sum + getDressiness(item), 0) / likely.length;
  return dressiness < DRESSED_UP;
}
