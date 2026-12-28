// Follows one public Pinterest board. Once a day it looks for new pins, and only those are shown to a model. Words and colours are kept, pictures are not.
import sharp from 'sharp';
import { AppError } from '../../../../domain/fail.ts';
import { HOUR } from '../../../../domain/time.ts';
import type { SavedLook } from '../../../../domain/types.ts';
import { hasAI } from '../../../ai/language.ts';
import type { AppContext } from '../../../context.ts';
import {
  getStoredBoard,
  type KeptBoard,
  type KeptPin,
  storeBoard,
} from '../../../database/store/board.ts';
import type { Store } from '../../../database/store/store.ts';
import { describeTaste, PICTURES_AT_ONCE, seeLooks } from './board.agent.ts';
import { withBoardLoves, withoutBoard } from './board-loves.ts';
import {
  type BoardPage,
  fetchPinPicture,
  findBoard,
  isNewer,
  type Pin,
  readBoardPage,
  stillThere,
} from './pinterest.ts';

const READ = 'board.read';
const MOST_LOOKS = 100;
const A_DAY = 22 * HOUR;

const queueReading = ({ jobs }: AppContext) => jobs.add(READ, {}, { key: READ });

/* ---------- following ---------- */
/** Takes back all that was learned from the board. */
function forgetTaste(store: Store) {
  const { board: _, ...look } = store.getSettings().look;
  store.setSettings({ look: { ...look, rules: withoutBoard(look.rules) } });
}

/** Follows this board instead of the one before. Fails when it is not there, so that nobody waits for nothing. */
export async function followBoard(context: AppContext, link: string) {
  const { store } = context;
  const url = await findBoard(link);
  const { name } = await readBoardPage(url);
  const changed = store.change(() => {
    forgetTaste(store);
    storeBoard(store, {
      url,
      name,
      reading: true,
      since: Date.now(),
      pins: [],
      loves: [],
      refused: [],
      learned: false,
    });
  }, 'Following');
  queueReading(context);
  return changed;
}
export function unfollowBoard({ store, jobs }: AppContext) {
  jobs.cancel(READ);
  return store.change(() => {
    forgetTaste(store);
    storeBoard(store, null);
  }, 'Unfollowed');
}
/** Looks for new pins now instead of tomorrow. */
export function readBoardNow(context: AppContext) {
  const { store, jobs } = context;
  const board = getStoredBoard(store);
  if (!board) {
    throw new AppError(404, 'no_board', 'No board is followed.');
  }
  if (jobs.getOpenJobs(READ).length) {
    throw new AppError(409, 'busy', 'Komoda is already on it.');
  }
  const changed = store.change(() => storeBoard(store, { ...board, reading: true }));
  queueReading(context);
  return changed;
}
/** The picture of one look, straight from Pinterest. */
export async function pictureOfLook({ store }: AppContext, id: string) {
  const pin = getStoredBoard(store)?.pins.find(one => one.id === id);
  if (!pin) {
    throw new AppError(404, 'not_found', 'This look is not here any more.');
  }
  return fetchPinPicture(pin.image);
}

/* ---------- reading ---------- */
/** While it was read, the board was let go or changed for another one. */
class Unfollowed extends Error {}

/** Changes the board that was followed at `since`. */
function update({ store }: AppContext, since: number, change: (board: KeptBoard) => KeptBoard) {
  store.change(() => {
    const board = getStoredBoard(store);
    if (board?.since !== since) {
      throw new Unfollowed();
    }
    storeBoard(store, change(board));
  });
}

const newestFirst = (one: Pin, other: Pin) => (isNewer(one.id, other.id) ? -1 : 1);
/** The looks that are kept: all that Pinterest shows now, in the order of the board, and then the newest others. Who arranges a board by hand can have old pins on top. If one of those made no room for itself, it would be read and paid for again every day. */
function mostRecent(pins: KeptPin[], page: BoardPage): KeptPin[] {
  const shown = page.pins.flatMap(({ id }) => pins.find(pin => pin.id === id) ?? []);
  const others = pins.filter(pin => !shown.includes(pin)).sort(newestFirst);
  return [...shown, ...others].slice(0, MOST_LOOKS);
}

const NO_CLOTHES = { style: 'casual', about: '', pieces: [] } satisfies Partial<SavedLook>;

/** Null when it is gone or not a picture. Trying again would not help then. */
async function openPicture({ image }: Pin): Promise<Buffer | null> {
  try {
    const { body } = await fetchPinPicture(image);
    await sharp(body).metadata();
    return body;
  } catch (error) {
    if (error instanceof AppError && error.code === 'board_away') {
      throw error;
    }
    return null;
  }
}

async function readPins(context: AppContext, pins: Pin[]): Promise<KeptPin[]> {
  const pictures = await Promise.all(pins.map(openPicture));
  const shown = pictures.filter(picture => picture !== null);
  const looks = shown.length ? await seeLooks(context, shown) : [];
  return pins.map((pin, index) => ({
    ...pin,
    ...((pictures[index] && looks.shift()) || NO_CLOTHES),
  }));
}

/** Words and likes for the profile, from all looks of the board together. */
async function learnTaste(context: AppContext, since: number, looks: SavedLook[]) {
  const { store } = context;
  const taste = looks.length ? await describeTaste(context, looks) : null;
  update(context, since, board => {
    const { board: _, ...look } = store.getSettings().look;
    const { rules, loves, refused } = withBoardLoves(look.rules ?? [], looks, board);
    store.setSettings({
      look: {
        ...look,
        rules,
        ...(taste?.words && { board: { ...taste, at: Date.now(), pictures: looks.length } }),
      },
    });
    return { ...board, loves, refused, learned: true };
  });
}

/** Null when it cannot be read now. What was learned from it stays: it may be back tomorrow. */
async function openBoard(
  context: AppContext,
  { url, since }: KeptBoard,
): Promise<BoardPage | null> {
  try {
    return await readBoardPage(url);
  } catch (error) {
    const problem = error instanceof AppError && error.code === 'board_gone' ? 'gone' : 'away';
    update(context, since, board => ({ ...board, checked: Date.now(), problem }));
    return null;
  }
}

async function readNewPins(context: AppContext, before: KeptBoard) {
  const { since } = before;
  const page = await openBoard(context, before);
  if (!page) {
    return;
  }
  update(context, since, ({ problem: _, ...board }) => {
    const pins = stillThere(board.pins, page);
    return {
      ...board,
      name: page.name,
      checked: Date.now(),
      pins,
      learned: board.learned && pins.length === board.pins.length,
    };
  });
  const known = new Set(before.pins.map(pin => pin.id));
  const fresh = page.pins.filter(pin => !known.has(pin.id));
  for (let start = 0; start < fresh.length; start += PICTURES_AT_ONCE) {
    const read = await readPins(context, fresh.slice(start, start + PICTURES_AT_ONCE));
    // kept at once, so that nothing is paid for twice when the rest fails
    update(context, since, board => ({
      ...board,
      pins: mostRecent([...board.pins, ...read], page),
      learned: false,
    }));
  }
  const after = getStoredBoard(context.store);
  if (after && !after.learned) {
    const looks = after.pins.filter(pin => pin.pieces.length > 0);
    await learnTaste(context, since, looks);
  }
}

/** `problem`: it stopped before the end. */
function endReading({ store }: AppContext, problem?: 'away') {
  const board = getStoredBoard(store);
  if (board) {
    const { reading: _, ...rest } = board;
    store.change(() => storeBoard(store, { ...rest, ...(problem && { problem }) }));
  }
}

/** Reads the board that is followed. When that changes on the way, it goes on with the new one. */
async function readBoard(context: AppContext) {
  for (let board = getStoredBoard(context.store); board; board = getStoredBoard(context.store)) {
    try {
      await readNewPins(context, board);
      return endReading(context);
    } catch (error) {
      if (!(error instanceof Unfollowed)) {
        throw error;
      }
    }
  }
}

function queueDailyReading(context: AppContext) {
  const board = getStoredBoard(context.store);
  const isDue = board && (board.reading || Date.now() - (board.checked ?? 0) > A_DAY);
  if (isDue && hasAI() && !context.jobs.getOpenJobs(READ).length) {
    queueReading(context);
  }
}

export function boardJobs(context: AppContext) {
  context.jobs.on(READ, () => readBoard(context), {
    tries: 2,
    retryOn: ['ai_down', 'board_away'],
    lane: 'look',
    dead: () => endReading(context, 'away'),
  });
  context.jobs.schedule(HOUR, () => queueDailyReading(context), 20_000);
}
