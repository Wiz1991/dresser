import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { capitalise } from '../../../../domain/clothes/names.ts';
import { DAY } from '../../../../domain/time.ts';
import { safeFetch } from '../../../http/safe-fetch.ts';
import { getDataDir } from '../../../paths.ts';
import { getShopByUrl } from './shops.ts';

const unzip = promisify(gunzip);
const LARGEST_LIST = 64 * 2 ** 20;
const KEEP = 7 * DAY;
const KEEP_WHEN_MISSING = DAY;
const MOST_LISTS = 12;
const MOST_PICTURES = 20;

const getListsAddress = () =>
  (process.env.ZARA_LISTS_URL || 'https://www.zara.com/sitemaps').replace(/\/+$/, '');

const isOn = () => process.env.ZARA_PICTURES === '1';

export async function getZaraPictures(address: string): Promise<string[]> {
  const url = new URL(address);
  const [, country, language] = /^\/([a-z]{2})\/([a-z]{2})\//.exec(url.pathname) ?? [];
  const page = /-p\d{8}\.html$/.exec(url.pathname)?.[0];
  if (!isOn() || !country || !page || getShopByUrl(url.hostname).name !== 'Zara') {
    return [];
  }

  const place = `${country}-${language}`;

  try {
    const stored = await findIn(await getListsFor(place, KEEP), page);
    return stored ?? (await findIn(await getListsFor(place, KEEP_WHEN_MISSING), page)) ?? [];
  } catch {
    return [];
  }
}

async function findIn(lists: string[], page: string): Promise<string[] | undefined> {
  for (const list of lists) {
    const entry = getEntry(await readList(list), page);
    if (entry) {
      return getPicturesIn(entry);
    }
  }
}

interface ListedAtZara {
  url: string;
  name: string;
  pictures: string[];
  isColourShownFirst: boolean;
}

export async function findInZaraLists(
  number: string,
  country: string,
): Promise<ListedAtZara | null> {
  const [article, colour] = [number.slice(0, 8).replace('/', ''), number.split('/')[2]];
  if (!isOn() || !/^\d{7}$/.test(article)) {
    return null;
  }

  const place = country === 'GB' ? 'uk' : country.toLowerCase();

  try {
    const stored = await getEntries(await getListsFor(place, KEEP), article);
    const entries = stored.length
      ? stored
      : await getEntries(await getListsFor(place, KEEP_WHEN_MISSING), article);

    return getListedAs(entries, colour);
  } catch {
    return null;
  }
}

async function getEntries(lists: string[], article: string): Promise<string[]> {
  const page = new RegExp(`<loc>[^<]*-p\\d${article}\\.html</loc>[^]*?</url>`, 'g');
  const found: string[] = [];

  for (const list of lists) {
    found.push(...((await readList(list)).match(page) ?? []));
  }

  return found;
}

function getListedAs(entries: string[], colour: string | undefined): ListedAtZara | null {
  const inColour = (entry: string) =>
    getPicturesIn(entry).filter(picture => !colour || getParts(picture).colour?.endsWith(colour));
  const fitting = entries.length > 1 ? entries.filter(entry => inColour(entry).length) : entries;
  const url = /<loc>([^<]+)<\/loc>/.exec(fitting[0] ?? '')?.[1];
  if (fitting.length !== 1 || !url) {
    return null;
  }

  const pictures = inColour(fitting[0]);

  return {
    url,
    name: nameIn(url),
    pictures,
    isColourShownFirst: pictures.length > 0 && pictures[0] === getPicturesIn(fitting[0])[0],
  };
}

function nameIn(url: string): string {
  const slug = new URL(url).pathname.split('/').at(-1)!;
  const words = decodeURIComponent(slug)
    .replace(/-p\d{8}\.html$/, '')
    .replace(/-+/g, ' ');

  return capitalise(words);
}

function getEntry(list: string, page: string): string | undefined {
  const at = list.indexOf(`${page}</loc>`);
  const end = list.indexOf('</url>', at);
  return at < 0 || end < 0 ? undefined : list.slice(at, end);
}

const getParts = (picture: string) => {
  const [, colour, kind] = /\/(\d{11})-([a-z]+)\d*\//.exec(picture) ?? [];
  return { colour, isAlone: kind === 'e' };
};

function getPicturesIn(entry: string): string[] {
  const pictures = [...entry.matchAll(/<image:loc>([^<]{1,1000})<\/image:loc>/g)].map(match =>
    match[1].replaceAll('&amp;', '&'),
  );
  const firstColour = pictures.length ? getParts(pictures[0]).colour : undefined;

  const rank = (picture: string) => {
    const { colour, isAlone } = getParts(picture);
    return (colour === firstColour ? 0 : 2) + (isAlone ? 0 : 1);
  };

  return pictures.sort((a, b) => rank(a) - rank(b)).slice(0, MOST_PICTURES);
}

const getFolder = () => join(getDataDir(), 'cache', 'zara');

const readList = async (file: string) =>
  (await unzip(await readFile(file), { maxOutputLength: LARGEST_LIST })).toString('utf8');

const onTheirWay = new Map<string, Promise<string[]>>();

function getListsFor(place: string, keep: number): Promise<string[]> {
  const key = `${place} ${keep}`;
  const underWay = onTheirWay.get(key);
  if (underWay) {
    return underWay;
  }

  const lists = getKeptOrNew(place, keep).finally(() => onTheirWay.delete(key));
  onTheirWay.set(key, lists);
  return lists;
}

async function getKeptOrNew(place: string, keep: number): Promise<string[]> {
  const index = await readList(await getKeptFile('sitemap-index.xml.gz', keep));
  const files: string[] = [];

  for (const name of getNamesFor(place, index)) {
    files.push(await getKeptFile(name, keep));
  }

  return files;
}

function getNamesFor(place: string, index: string): string[] {
  const [country] = place.split('-');
  const inCountry = index.match(
    new RegExp(`sitemap-images-${country}-[a-z]{2}(?:-\\d+)?\\.xml\\.gz`, 'g'),
  );
  const all = [...new Set(inCountry)];
  const inLanguage = all.filter(name => name.startsWith(`sitemap-images-${place}`));
  return (inLanguage.length ? inLanguage : all).slice(0, MOST_LISTS);
}

async function getKeptFile(name: string, keep: number): Promise<string> {
  const file = join(getFolder(), name);
  const info = await stat(file).catch(() => null);
  if (info && info.mtimeMs > Date.now() - keep) {
    return file;
  }

  const { status, body } = await safeFetch(`${getListsAddress()}/${name}`, { timeout: 60_000 });
  if (status !== 200) {
    throw new Error(`no list ${name}`);
  }

  await mkdir(getFolder(), { recursive: true });
  const half = `${file}.${randomUUID()}.new`;
  await writeFile(half, body);
  await rename(half, file);
  return file;
}
