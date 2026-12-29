import { z } from 'zod';
import { AppError } from '../../../../domain/app-error.ts';
import { type Fetched, parseWebUrl, safeFetch } from '../../../http/safe-fetch.ts';
import { isSwitchedOff } from '../../../server-settings.ts';

const LIVE = 'https://widgets.pinterest.com';
const PICTURES = 'https://i.pinimg.com';
const MOST_BYTES = 6 * 2 ** 20;
const PINTEREST = /^(?:[a-z]{2,3}\.)?pinterest\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/;
const SHORT = 'pin.it';

const NOT_A_PERSON = new Set([
  '_',
  'about',
  'business',
  'categories',
  'explore',
  'ideas',
  'login',
  'news_hub',
  'pin',
  'search',
  'settings',
  'today',
  'topics',
  'url_shortener',
]);

const standIn = () => process.env.PINTEREST_BASE_URL?.replace(/\/$/, '');

export interface Pin {
  id: string;
  image: string;
}

export interface BoardPage {
  name: string;
  total: number;
  pins: Pin[];
}

const createNotABoardError = () =>
  new AppError(
    400,
    'not_a_board',
    'This is not the link of a board. Open the board and copy its link.',
  );

const createBoardGoneError = () =>
  new AppError(404, 'board_gone', 'No board was found there. It has to be public.');

const createBoardAwayError = () =>
  new AppError(502, 'board_away', 'Pinterest did not answer. Try again later.');

function refuseWhenOff() {
  if (isSwitchedOff('pinterest')) {
    throw new AppError(409, 'no_pinterest', 'Pinterest is not set up on this server.');
  }
}

function linkIn(text: string): URL {
  const [link] = /https?:\/\/\S+/i.exec(text) ?? [];
  return parseWebUrl(link ?? `https://${text.trim()}`);
}

function getBoardIn({ hostname, origin, pathname }: URL): string | null {
  if (!PINTEREST.test(hostname) && origin !== standIn()) {
    return null;
  }

  const [user, board] = pathname.split('/').filter(Boolean);
  const isBoard = user && board && !NOT_A_PERSON.has(user.toLowerCase()) && !board.startsWith('_');
  return isBoard ? `https://www.pinterest.com/${user}/${board}/` : null;
}

export async function findBoard(text: string): Promise<string> {
  refuseWhenOff();
  let link: URL;

  try {
    link = linkIn(text);
  } catch {
    throw createNotABoardError();
  }

  if (link.hostname === SHORT) {
    const short = standIn() ? `${standIn()}/${SHORT}${link.pathname}` : link.href;
    const opened = await safeFetch(short).catch(() => {
      throw createBoardAwayError();
    });

    link = new URL(opened.url);
  }

  const address = getBoardIn(link);
  if (!address) {
    throw createNotABoardError();
  }

  return address;
}

const PinAnswer = z.object({
  id: z.string().regex(/^\d{1,30}$/),
  images: z.record(z.string(), z.object({ url: z.string() })).nullish(),
});

const BoardAnswer = z.object({
  data: z.object({
    board: z.object({ name: z.string(), pin_count: z.number() }),
    pins: z.array(z.unknown()),
  }),
});

const isPicture = (address: string) =>
  URL.canParse(address) && [PICTURES, standIn()].includes(new URL(address).origin);

function readPin(answer: unknown): Pin | [] {
  const pin = PinAnswer.safeParse(answer).data;
  const image = pin?.images?.['564x']?.url;
  return pin && image && isPicture(image) ? { id: pin.id, image } : [];
}

export async function readBoardPage(board: string): Promise<BoardPage> {
  refuseWhenOff();
  const [user, slug] = new URL(board).pathname.split('/').filter(Boolean);
  const address = `${standIn() ?? LIVE}/v3/pidgets/boards/${user}/${slug}/pins/`;
  let answer: Fetched;

  try {
    answer = await safeFetch(address, { accept: 'application/json', max: MOST_BYTES });
  } catch {
    throw createBoardAwayError();
  }

  if (answer.status === 404) {
    throw createBoardGoneError();
  }

  let page: z.infer<typeof BoardAnswer>;

  try {
    page = BoardAnswer.parse(JSON.parse(answer.body.toString('utf8')));
  } catch {
    throw createBoardAwayError();
  }

  const { board: about, pins } = page.data;

  return {
    name: about.name.trim().slice(0, 100) || 'Pinterest',
    total: about.pin_count,
    pins: pins.flatMap(readPin),
  };
}

export async function fetchPinPicture(address: string): Promise<{ type: string; body: Buffer }> {
  refuseWhenOff();

  const gone = () =>
    new AppError(404, 'no_picture', 'Pinterest does not have this picture any more.');

  if (!isPicture(address)) {
    throw gone();
  }

  const { status, type, body } = await safeFetch(address, {
    accept: 'image/*',
    max: MOST_BYTES,
  }).catch(error => {
    throw error instanceof AppError && error.code === 'too_big' ? gone() : createBoardAwayError();
  });
  if (status >= 500 || status === 429) {
    throw createBoardAwayError();
  }
  if (status !== 200 || !/^image\/(jpeg|png|webp|gif)\b/i.test(type)) {
    throw gone();
  }

  return { type, body };
}

export const isNewer = (one: string, other: string) => BigInt(one) > BigInt(other);

export function stillThere<T extends { id: string }>(known: T[], { total, pins }: BoardPage): T[] {
  const there = new Set(pins.map(pin => pin.id));
  const isWhole = pins.length >= total;
  const isInOrder = pins.every((pin, index) => !index || isNewer(pins[index - 1].id, pin.id));
  const oldest = pins.at(-1)?.id;
  const isOutOfSight = (id: string) => !isWhole && (!isInOrder || !oldest || isNewer(oldest, id));
  return known.filter(({ id }) => there.has(id) || isOutOfSight(id));
}
