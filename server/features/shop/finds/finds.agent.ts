import { AppError } from '../../../../domain/app-error.ts';
import { getPerson } from '../../../../domain/stylist/person.ts';
import { describeProfile } from '../../../../domain/stylist/profile.ts';
import { listOf } from '../../../../domain/text.ts';
import { DAY, toDayKey } from '../../../../domain/time.ts';
import type { Advice, Deal, Forecast, Item, Settings } from '../../../../domain/types.ts';
import { askAI } from '../../../ai/ask.ts';
import { requireSearch } from '../../../ai/language.ts';
import type { AppContext } from '../../../context.ts';
import { getBoard } from '../../../database/store/board.ts';
import { removeTrackingParameters } from '../../imports/product/product-address.ts';
import { addNotice, removeNotice } from '../../notifications/notifications.ts';

import { deletePicture, formatPrice } from '../product-page.ts';
import { type Candidate, type Checking, checkOffers } from './check-offers.ts';
import { type Comparison, comparePictures } from './compare-pictures.ts';
import { SEARCH_SHOPS, searchText } from './finds.prompt.ts';
import { SearchReply } from './finds.schema.ts';
import { FORGOTTEN, type Forgotten, getLessonsFrom, refusedProducts } from './lessons.ts';
import { type Want, whatToLookFor } from './search-ideas.ts';
import { getMostWorn, getWardrobeSheet, readStyle, type SeenStyle } from './style-from-pictures.ts';

const MOST_FINDS = 5;
const MOST_ALIKE = 2;
const MOST_UNCONFIRMED = 2;

export interface Compared extends Candidate {
  looks?: Comparison;
}

const isWorthShowing = ({ looks, isUnwanted }: Compared) =>
  looks?.verdict !== 'no' && (!isUnwanted || looks?.verdict === 'belongs');

const rank = ({ looks, isUnwanted, deal }: Compared) =>
  (looks?.verdict === 'belongs' ? 4 : 0) +
  (deal.verified ? 2 : 0) +
  (deal.was ? 1 : 0) -
  (isUnwanted ? 3 : 0);

export function chooseFinds(candidates: Compared[]): Compared[] {
  const count = new Map<string, number>();
  const hasRoom = (key: string, most: number) => (count.get(key) ?? 0) < most;
  const chosen: Compared[] = [];
  const isConfirmed = (candidate: Compared) => candidate.deal.priceConfirmed === true;
  const inOrder = candidates
    .filter(isWorthShowing)
    .sort((a, b) => +isConfirmed(b) - +isConfirmed(a) || rank(b) - rank(a));

  for (const candidate of inOrder) {
    const { deal } = candidate;

    const limits: [key: string, most: number][] = [
      ['all', MOST_FINDS],
      [`kind ${deal.item?.type}`, MOST_ALIKE],
      [`shop ${deal.shop}`, MOST_ALIKE],
      ...(isConfirmed(candidate) ? [] : [['unconfirmed', MOST_UNCONFIRMED] as [string, number]]),
    ];

    if (limits.every(([key, most]) => hasRoom(key, most))) {
      limits.forEach(([key]) => count.set(key, (count.get(key) ?? 0) + 1));
      chosen.push(candidate);
    }
  }

  return chosen;
}

const RUNNING = 'deals:running';
const OUTCOME = 'deals';
const TURN = 'deals:turn';
const LAST_RUN = 'finds:last';
const STOPPED = 'finds:stopped';
const LINK = '#wardrobe-wanted';
const MOST_SEARCHES = 6;

interface LastRun {
  at: number;
  found?: number;
}

export const getLastRun = (context: AppContext) => context.store.getValue<LastRun>(LAST_RUN);

class Stopped extends Error {}

export function stopFinding(context: AppContext) {
  context.store.setValue(STOPPED, Date.now());
  context.jobs.cancel('deals.run');
  removeNotice(context, RUNNING);
}

const isStopped = (context: AppContext, askedAt: number) =>
  (context.store.getValue<number>(STOPPED) ?? 0) >= askedAt;

const goOn = (context: AppContext, askedAt: number) => {
  if (isStopped(context, askedAt)) {
    throw new Stopped();
  }
};

function getComingWeather(context: AppContext): number | undefined {
  const hours = (context.store.getValue<Forecast>('forecast')?.hours ?? []).slice(0, 14 * 24);

  return hours.length > 48
    ? hours.reduce((sum, hour) => sum + hour.feels, 0) / hours.length
    : undefined;
}

function decideWhatToLookFor(
  context: AppContext,
  items: Item[],
  settings: Settings,
  only?: string,
) {
  return whatToLookFor(items, settings, {
    turn: context.store.getValue<number>(TURN) ?? 0,
    feels: getComingWeather(context),
    only,
    looks: getBoard(context.store)?.looks,
    advice: context.store.getValue<Advice>('advice') ?? undefined,
  });
}

async function searchShops(context: AppContext, text: string, country: string) {
  const listed = new Set<string>();

  const { offers } = await askAI(context, {
    what: 'finds:search',
    job: 'search',
    effort: 'medium',
    system: SEARCH_SHOPS,
    text,
    schema: SearchReply,
    web: {
      maxUses: MOST_SEARCHES,
      country,
      listed: address => {
        if (URL.canParse(address)) {
          listed.add(removeTrackingParameters(address));
        }
      },
    },
    maxTokens: 12_000,
  });

  return { offers, listed };
}

function getKnownAddresses(context: AppContext, items: Item[]): Set<string> {
  const { store } = context;
  const owned = items.flatMap(({ url }) =>
    url && URL.canParse(url) ? [removeTrackingParameters(url)] : [],
  );

  return new Set([
    ...store.getAll('deal').map(deal => deal.url),
    ...store.getAll('watch').map(watch => watch.url),
    ...owned,
  ]);
}

async function compareWithWardrobe(
  context: AppContext,
  sheet: Buffer | null,
  style: SeenStyle | null,
  candidates: Candidate[],
): Promise<Compared[]> {
  if (!sheet) {
    return candidates;
  }

  const pictures = new Map<Candidate, Buffer>();

  for (const candidate of candidates) {
    const { image } = candidate.deal;
    const picture = image && (await context.media.read(image).catch(() => null));
    if (picture) {
      pictures.set(candidate, picture);
    }
  }

  const words = style?.corrected ?? style?.summary;
  const { store } = context;

  const profile = describeProfile({
    items: store.getAll('item'),
    settings: store.getSettings(),
    advice: store.getValue<Advice>('advice') ?? undefined,
  });

  const answers = await comparePictures(context, sheet, [...pictures.values()], words, profile);
  const order = [...pictures.keys()];

  return candidates.map(candidate => ({
    ...candidate,
    looks: answers[order.indexOf(candidate)],
  }));
}

function keepFinds(context: AppContext, chosen: Compared[]): Deal[] {
  const { store } = context;
  const now = Date.now();

  const deals = chosen.map(({ deal, looks }, index) => ({
    ...deal,
    reasons: [...(looks?.reason ? [looks.reason] : []), ...(deal.reasons ?? [])].slice(0, 3),
    found: now - index,
    checked: now - index * 1000,
  }));

  chosen
    .flatMap(({ addresses }) => addresses)
    .forEach(address => store.markHandled(`deal:${address}`));

  if (deals.length) {
    store.change(() => deals.forEach(deal => store.save('deal', deal)));
  }

  return deals;
}

const tell = (context: AppContext, title: string, body: string) =>
  addNotice(context, { key: OUTCOME, kind: 'deal', title, body, link: LINK });

export async function showSearching(context: AppContext) {
  removeNotice(context, OUTCOME);

  await addNotice(context, {
    key: RUNNING,
    kind: 'job',
    title: 'Searching shops',
    body: 'This takes a few minutes. You can leave this page.',
    link: LINK,
  });
}

export async function tellFailure(context: AppContext, reason: string) {
  removeNotice(context, RUNNING);
  await tell(context, 'The search stopped early', reason);
}

async function tellResult(context: AppContext, deals: Deal[]) {
  if (!deals.length) {
    return tell(
      context,
      'No new suggestions',
      'Nothing new in your size that goes with your clothes.',
    );
  }

  const now = Date.now();
  const names = deals
    .slice(0, 3)
    .map(deal => `${deal.title}, ${formatPrice(deal.price, deal.currency)}`);

  await addNotice(
    context,
    {
      key: `deals:${toDayKey(now)}`,
      kind: 'deal',
      title: deals.length === 1 ? '1 new suggestion' : `${deals.length} new suggestions`,
      body: `${listOf(names)}.`,
      link: LINK,
      due: now + 7 * DAY,
    },
    { push: deals.some(deal => deal.verified) },
  );

  removeNotice(context, OUTCOME);
}

async function withoutPayingTwice<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw error instanceof Error ? Object.assign(error, { final: true }) : error;
  }
}

async function lookThroughShops(
  context: AppContext,
  wants: Want[],
  items: Item[],
  askedAt: number,
): Promise<Deal[]> {
  const { store } = context;
  const settings = store.getSettings();
  const earlier = store.getAll('deal');
  const lessons = getLessonsFrom(earlier, store.getValue<Forgotten>(FORGOTTEN) ?? {});
  const worn = getMostWorn(items);
  const sheet = await getWardrobeSheet(context, worn);
  const style = await readStyle(context, worn, sheet);
  goOn(context, askedAt);
  const text = searchText(wants, { settings, items, style, lessons });
  const { offers, listed } = await searchShops(context, text, settings.country);
  goOn(context, askedAt);

  const checking: Checking = {
    dresser: context,
    settings,
    items,
    who: getPerson(items, settings),
    wants,
    lessons,
    refused: refusedProducts(earlier),
    listed,
    known: getKnownAddresses(context, items),
  };

  return withoutPayingTwice(async () => {
    const candidates = await checkOffers(checking, offers);
    let chosen: Compared[] = [];

    try {
      goOn(context, askedAt);
      const compared = await compareWithWardrobe(context, sheet, style, candidates);
      goOn(context, askedAt);
      chosen = chooseFinds(compared);
    } finally {
      const stored = new Set(chosen.map(({ deal }) => deal.id));

      candidates
        .filter(({ deal }) => !stored.has(deal.id))
        .forEach(({ deal }) => deletePicture(context, deal));
    }

    return keepFinds(context, chosen);
  });
}

function explainFailure(error: unknown) {
  if (error instanceof AppError && error.code === 'unreadable') {
    return new AppError(error.status, error.code, 'The search found nothing usable. Try again.');
  }

  return error;
}

interface FindOptions {
  only?: string;
  askedAt?: number;
}

export async function findClothes(
  context: AppContext,
  { only, askedAt = Date.now() }: FindOptions = {},
) {
  const { store } = context;
  requireSearch(context);

  if (isStopped(context, askedAt)) {
    return 0;
  }

  const items = store.getAll('item').filter(item => item.status !== 'away');
  const wants = decideWhatToLookFor(context, items, store.getSettings(), only);

  if (!wants.length) {
    removeNotice(context, RUNNING);

    await tell(
      context,
      'Nothing to search for',
      only
        ? 'This item is no longer missing.'
        : 'Your likes and dislikes rule everything out. Change them in You, Style.',
    );

    return 0;
  }

  await showSearching(context);
  let found: number | undefined;

  try {
    const deals = await lookThroughShops(context, wants, items, askedAt);
    found = deals.length;
    store.setValue(TURN, (store.getValue<number>(TURN) ?? 0) + 1);
    await tellResult(context, deals);
  } catch (error) {
    if (!isStopped(context, askedAt)) {
      throw explainFailure(error);
    }
  } finally {
    store.setValue(LAST_RUN, { at: askedAt, found } satisfies LastRun);
  }

  removeNotice(context, RUNNING);
  return found ?? 0;
}
