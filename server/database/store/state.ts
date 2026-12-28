// What a screen loads after every change.

import { removeOldStain } from '../../../domain/laundry/availability.ts';
import { toWearing } from '../../../domain/outfits/outfit.ts';
import { DAY } from '../../../domain/time.ts';
import type {
  Advice,
  Forecast,
  Item,
  Machine,
  Outing,
  Rates,
  Settings,
  State,
} from '../../../domain/types.ts';
import { getBoard } from './board.ts';
import type { Store } from './store.ts';
import { isNoticeForTablet, toTabletItem, toTabletSettings } from './tablet-view.ts';

const PLANS_STAY_FOR = 2 * DAY;
const LOG_REACHES_BACK = 60 * DAY;

/** The lists that only the owner's own screens show. A tablet gets them empty. */
type OwnersLists = Pick<
  State,
  | 'outfits'
  | 'drafts'
  | 'deals'
  | 'watches'
  | 'flatlays'
  | 'tryons'
  | 'bodyPhotos'
  | 'integrations'
  | 'tablets'
>;
type ForRole = OwnersLists &
  Pick<State, 'items' | 'settings' | 'notices' | 'rates' | 'advice' | 'board'>;

export function buildState(store: Store, role: State['role']): State {
  const unkept = new Set(store.getUntrackedItems().map(item => item.id));
  const keptOnly = (ids: string[]) => withoutThese(ids, unkept);
  const now = Date.now();
  const stored = store.getSettings();
  const items = store.getAll('item').map(item => removeOldStain(item, now, stored));
  const settings = { ...stored, homeSet: keptOnly(stored.homeSet) };
  const day = (store.getValue<Outing[]>('day') ?? []).map(outing => ({
    ...outing,
    ids: keptOnly(outing.ids),
  }));
  const machine = store.getValue<Machine>('machine');
  const dryer = store.getValue<Machine>('dryer');
  return {
    rev: store.getRevision(),
    now,
    role,
    plans: store.getAll('plan').filter(plan => plan.at > now - PLANS_STAY_FOR),
    trips: store.getAll('trip'),
    skips: store.getValue<Record<string, number[]>>('skips') ?? {},
    day,
    again: keptOnly(store.getValue<string[]>('again') ?? []),
    emptied: store.getValue<string[]>('emptied') ?? [],
    wearing: toWearing(day),
    homeAt: store.getValue<number>('homeAt'),
    log: store.getWearLog(now - LOG_REACHES_BACK),
    forecast: store.getValue<Forecast>('forecast'),
    ...(machine && { machine }),
    ...(dryer && { dryer }),
    ...(role === 'owner'
      ? forOwner(store, items, settings, unkept)
      : forTablet(store, items, settings)),
  };
}

function forOwner(store: Store, items: Item[], settings: Settings, unkept: Set<string>): ForRole {
  const rates = store.getValue<Rates>('rates');
  const advice = store.getValue<Advice>('advice');
  const board = getBoard(store);
  const outfits = store.getAll('outfit').map(outfit => ({
    ...outfit,
    ids: withoutThese(outfit.ids, unkept),
  }));
  return {
    items,
    settings,
    notices: newestNotices(store),
    ...(rates && { rates }),
    ...(advice && { advice }),
    ...(board && { board }),
    outfits: outfits.sort(newestFirst),
    drafts: store.getAll('draft').sort(newestFirst),
    deals: store
      .getAll('deal')
      .filter(deal => deal.state !== 'hidden')
      .sort((a, b) => b.checked - a.checked),
    watches: store.getAll('watch'),
    flatlays: store.getAll('flatlay').filter(flatLay => !unkept.has(flatLay.itemId)),
    tryons: store.getAll('tryon').sort(newestFirst),
    bodyPhotos: store.getAll('bodyphoto'),
    integrations: store.getAll('integration'),
    tablets: store.getAll('tablet'),
  };
}

const forTablet = (store: Store, items: Item[], settings: Settings): ForRole => ({
  items: items.map(toTabletItem),
  settings: toTabletSettings(settings, items),
  notices: newestNotices(store).filter(isNoticeForTablet),
  outfits: [],
  drafts: [],
  deals: [],
  watches: [],
  flatlays: [],
  tryons: [],
  bodyPhotos: [],
  integrations: [],
  tablets: [],
});

const withoutThese = (ids: string[], left: Set<string>) =>
  left.size > 0 ? ids.filter(id => !left.has(id)) : ids;
const newestNotices = (store: Store) => store.getAll('notice').sort((a, b) => b.at - a.at);
const newestFirst = (a: { created: number }, b: { created: number }) => b.created - a.created;
