import { and, eq, inArray } from 'drizzle-orm';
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
import { getCurrentUserId } from '../../current-user.ts';
import { isSwitchedOff } from '../../server-settings.ts';
import { media } from '../schema/index.ts';
import { getBoard } from './board.ts';
import type { Store } from './store.ts';
import { isNoticeForTablet, toTabletItem, toTabletSettings } from './tablet-view.ts';

const PLANS_STAY_FOR = 2 * DAY;
const LOG_REACHES_BACK = 62 * DAY;

type OwnersLists = Pick<
  State,
  | 'outfits'
  | 'drafts'
  | 'deals'
  | 'watches'
  | 'flatlays'
  | 'tryons'
  | 'bodyPhotos'
  | 'shopPictures'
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
  const zones = store.getZones();

  return {
    rev: store.getRevision(),
    now,
    ...(zones.length > 0 && { zones }),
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
    notices: getNewestNotices(store),
    ...(rates && { rates }),
    ...(advice && { advice }),
    ...(board && { board }),
    outfits: outfits.sort(compareNewestFirst),
    drafts: store.getAll('draft').sort(compareNewestFirst),
    deals: store
      .getAll('deal')
      .filter(deal => deal.state !== 'hidden')
      .sort((a, b) => b.checked - a.checked),
    watches: store.getAll('watch'),
    flatlays: store.getAll('flatlay').filter(flatLay => !unkept.has(flatLay.itemId)),
    tryons: store.getAll('tryon').sort(compareNewestFirst),
    bodyPhotos: store.getAll('bodyphoto'),
    shopPictures: listShopPictures(store, items),
    integrations: listIntegrations(store),
    tablets: store.getAll('tablet'),
  };
}

function listIntegrations(store: Store) {
  const hasOnlyGmail = !store.getValue('secret:mail');

  return store
    .getAll('integration')
    .filter(({ id }) => id !== 'mail' || !hasOnlyGmail || !isSwitchedOff('gmail'));
}

const forTablet = (store: Store, items: Item[], settings: Settings): ForRole => ({
  items: items.map(toTabletItem),
  settings: toTabletSettings(settings, items),
  notices: getNewestNotices(store).filter(isNoticeForTablet),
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

function listShopPictures(store: Store, items: Item[]): string[] {
  const pictures = items.flatMap(({ photos }) => photos.more ?? []);
  if (!pictures.length) {
    return [];
  }

  return store.db
    .select({ id: media.id })
    .from(media)
    .where(
      and(
        eq(media.userId, getCurrentUserId()),
        eq(media.kind, 'shop'),
        inArray(media.id, pictures),
      ),
    )
    .all()
    .map(({ id }) => id);
}

const withoutThese = (ids: string[], left: Set<string>) =>
  left.size > 0 ? ids.filter(id => !left.has(id)) : ids;

const getNewestNotices = (store: Store) => store.getAll('notice').sort((a, b) => b.at - a.at);

const compareNewestFirst = (a: { created: number }, b: { created: number }) =>
  b.created - a.created;
