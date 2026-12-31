import type { Found } from '@komoda/documents/product-pages/product-types.ts';
import { getShopByUrl } from '@komoda/documents/product-pages/shops.ts';
import {
  type Department,
  getChartPart,
  getDepartment,
  hasBodyParts,
} from '@komoda/documents/size-charts/chart-sections.ts';
import { decodePath, MOST_LINKS } from '@komoda/documents/size-charts/guide-links.ts';
import { type Chart } from '@komoda/documents/size-charts/read-chart.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { TYPES } from '@komoda/domain/clothes/kinds.ts';
import type { GarmentType } from '@komoda/domain/types.ts';
import { z } from 'zod';
import { askAI } from '../../ai/ask.ts';
import { quoteUntrustedText } from '../../ai/attachments.ts';
import { hasSearch } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { PerUser } from '../../current-user.ts';
import { decodePage, safeFetch } from '../../http/safe-fetch.ts';
import { readDocument } from '../../jobs/read-document.ts';
import { readSizeChart } from './size-chart.ts';

const DAY = 24 * 60 * 60_000;
const KEEP_ADDRESSES_FOR = 90 * DAY;
const KEEP_NOTHING_FOR = 7 * DAY;
const KEEP_PAGES_FOR = 5 * 60_000;
const LARGEST_PAGE = 6 * 2 ** 20;
const PAGE_TIMEOUT = 10_000;

const SHOPIFY_ADDRESSES = ['/pages/size-guide', '/pages/size-chart', '/pages/sizing'];

export interface SizeGuide {
  name: string;
  url: string;
  department: Department;
}

interface GuidePage {
  url: string;
  html: string;
}

interface Wanted {
  type: GarmentType;
  size: string;
}

interface Search {
  url: string;
  brand?: string;
  isShopOfBrand: boolean;
  department: Department;
  type: GarmentType;
  html?: string;
  key: string;
}

interface StoredAddresses {
  at: number;
  urls: string[];
}

export async function getProductDepartment(context: AppContext, url: string, page: Found) {
  const preferred = context.store.getSettings().dept;
  const address = decodePath(url);

  if (page.state !== 'ok') {
    return getDepartment([address], preferred);
  }

  const inPage = page.html ? await readDocument('departments', page.html).catch(() => []) : [];

  return getDepartment([address, page.product.name, ...inPage], preferred);
}

async function createSearch(
  context: AppContext,
  url: string,
  page: Found,
  type: GarmentType,
): Promise<Search> {
  const shop = getShopByUrl(new URL(url).hostname);
  const product = page.state === 'ok' ? page.product : null;
  const brand = product?.brand ?? (shop.own ? shop.name : undefined);
  const department = await getProductDepartment(context, url, page);

  const isShopOfBrand =
    shop.own || !brand || brand.toLowerCase() === shop.name.toLowerCase() || !shop.known;

  const whose = brand ? brand.toLowerCase() : new URL(url).hostname;

  return {
    url,
    brand,
    isShopOfBrand,
    department,
    type,
    html: page.state === 'ok' ? page.html : undefined,
    key: `sizeguide:${whose}:${department}:${getChartPart(type)}`,
  };
}

export function createGuideReader(context: AppContext) {
  const opened = new PerUser<{ key: string; pages: GuidePage[] } | null>(() => null);

  const keep = (key: string, pages: GuidePage[]) => {
    const current = { key, pages };
    opened.value = current;

    setTimeout(() => {
      if (opened.value === current) {
        opened.value = null;
      }
    }, KEEP_PAGES_FOR).unref();
  };

  return async (
    url: string,
    page: Found,
    wanted: Wanted,
  ): Promise<{ chart: Chart; guide: SizeGuide } | null> => {
    if (!hasBodyParts(wanted.type) || page.state === 'gone' || page.state === 'down') {
      return null;
    }

    const search = await createSearch(context, url, page, wanted.type);
    const { department } = search;
    const key = `${search.key}:${wanted.type}:${url}`;
    const kept = opened.value?.key === key ? opened.value.pages : null;

    if (kept) {
      return (
        (await readFirst(kept, wanted, department)) ??
        readByModel(context, kept, wanted, department)
      );
    }

    const atShop = search.isShopOfBrand ? await openGuidesOfShop(search, wanted) : [];
    const found = await readFirst(atShop, wanted, department);

    if (found) {
      keep(key, atShop);
      return found;
    }

    const onWeb = await openAll(await findAddresses(context, search));
    const pages = [...atShop, ...onWeb];
    keep(key, pages);

    return (
      (await readFirst(onWeb, wanted, department)) ??
      readByModel(context, pages, wanted, department)
    );
  };
}

const createAnswer = (page: GuidePage, chart: Chart, department: Department) => ({
  chart,
  guide: { url: page.url, name: getShopByUrl(new URL(page.url).hostname).name, department },
});

async function readFirst(pages: GuidePage[], wanted: Wanted, department: Department) {
  for (const page of pages) {
    const chart = await readByRules(page, wanted, department);
    if (chart && isUseful(chart)) {
      return createAnswer(page, chart, department);
    }
  }

  return null;
}

async function readByModel(
  context: AppContext,
  pages: GuidePage[],
  { type, size }: Wanted,
  department: Department,
) {
  const likeliest = await findPageWithSizes(pages, size);
  if (!likeliest) {
    return null;
  }

  const chart = await readSizeChart(context, likeliest.html, type, size, true, department);
  return isUseful(chart) ? createAnswer(likeliest, chart, department) : null;
}

const readByRules = ({ html }: GuidePage, { type, size }: Wanted, department: Department) =>
  readDocument('chart', html, type, size, true, department).catch(() => null);

const isUseful = (chart: Chart) => chart.kind === 'garment' || !!chart.body;

async function findPageWithSizes(pages: GuidePage[], size: string) {
  for (const page of pages) {
    if (await mentionsSizes(page.html, size)) {
      return page;
    }
  }
}

async function mentionsSizes(html: string, size: string) {
  const text = await readDocument('text', html).catch(() => '');
  const numbers = text.match(/\b\d{2,3}\b/g) ?? [];
  return numbers.length > 12 && text.toUpperCase().includes(size.toUpperCase());
}

const findLinks = ({ html, url }: GuidePage, type: GarmentType, department: Department) =>
  readDocument('guides', html, url, type, department).catch(() => []);

async function openGuidesOfShop({ url, html, type, department }: Search, wanted: Wanted) {
  if (!html) {
    return [];
  }

  const isShopify = /cdn\.shopify\.com|Shopify\.(?:theme|shop)/.test(html);
  const links = await findLinks({ html, url }, type, department);
  const guessed = isShopify ? SHOPIFY_ADDRESSES.map(path => new URL(path, url).href) : [];
  const pages = await openAll([...new Set([...links, ...guessed])]);

  const charts = await Promise.all(pages.map(page => readByRules(page, wanted, department)));
  if (charts.some(chart => chart && isUseful(chart))) {
    return pages;
  }

  const seen = new Set([...links, ...guessed, ...pages.map(page => page.url)]);

  const linked = await Promise.all(pages.map(page => findLinks(page, type, department)));
  const deeper = linked.flat().filter(link => !seen.has(link));

  return [...pages, ...(await openAll([...new Set(deeper)].slice(0, MOST_LINKS)))];
}

async function openAll(urls: string[]): Promise<GuidePage[]> {
  const pages = await Promise.all(urls.map(openGuide));
  return pages.filter(page => page !== null);
}

async function openGuide(url: string): Promise<GuidePage | null> {
  try {
    const page = await safeFetch(url, {
      accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
      max: LARGEST_PAGE,
      timeout: PAGE_TIMEOUT,
    });

    const isPage = page.status === 200 && /html|xml|^$/i.test(page.type);
    return isPage ? { url: page.url, html: decodePage(page) } : null;
  } catch (error) {
    if (error instanceof AppError) {
      return null;
    }

    throw error;
  }
}

const Addresses = z.object({ pages: z.array(z.string()).max(8) });

const INSTRUCTIONS =
  "Find pages with the size chart of a clothing brand. Return pages that show a table with centimetres or inches for each size, best first: the brand's own size guide for this department and kind of clothes, in any country, then the size guide of the shop, then a shop or a size chart site that repeats the brand's own table. Leave out general charts that are not of this brand. Full addresses you saw in the results, never made up. Return an empty list when there is none.";

async function findAddresses(context: AppContext, search: Search): Promise<string[]> {
  const { store } = context;
  const stored = store.getValue<StoredAddresses>(search.key);
  const keepFor = stored?.urls.length ? KEEP_ADDRESSES_FOR : KEEP_NOTHING_FOR;

  if (stored && Date.now() - stored.at < keepFor) {
    return stored.urls;
  }
  if (!hasSearch(context)) {
    return [];
  }

  try {
    const { pages } = await askAI(context, {
      what: 'sizeguide',
      job: 'search',
      system: INSTRUCTIONS,
      text: describeSearch(search),
      schema: Addresses,
      web: { maxUses: 3, country: store.getSettings().country },
    });

    const urls = pages.filter(url => URL.canParse(url)).slice(0, MOST_LINKS);
    store.setValue(search.key, { at: Date.now(), urls } satisfies StoredAddresses);
    return urls;
  } catch (error) {
    if (!(error instanceof AppError)) {
      throw error;
    }

    context.log.info({ code: error.code }, 'size guide search failed');
    return [];
  }
}

function describeSearch({ url, brand, department, type }: Search) {
  const { hostname } = new URL(url);

  const facts = [
    brand && `Brand: ${brand}`,
    `Shop: ${getShopByUrl(hostname).name} (${hostname})`,
    `Product address: ${decodePath(url).slice(0, 200)}`,
    `Kind of clothes: ${TYPES[type].label}`,
    department !== 'any' && `Department: ${department}`,
  ].filter(Boolean);

  return quoteUntrustedText('product', facts.join('\n'));
}
