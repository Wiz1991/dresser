import type { GarmentType } from '@komoda/domain/types.ts';
import { load } from 'cheerio';
import { listOf, type PageNode, toText } from '../product-pages/page-values.ts';
import { parseJsonLd } from '../product-pages/structured-data.ts';
import { type Department, isForDepartment, scoreSection } from './chart-sections.ts';

export const MOST_LINKS = 4;

const GUIDE_WORDS =
  /siz(?:e|ing)[-_ ]?(?:and[-_ ]fit|fit|guides?|charts?|tables?|help)|fit[-_ ]?guides?|(?:^|[/ ])sizing(?:$|[/?. ])|tabel[ae][-_ ]?rozmiar|rozmiar[óo]wk|przewodnik[-_ ]po[-_ ]rozmiar|gr(?:ö|oe)(?:ß|ss)en[-_ ]?(?:tabelle|berater|guide)|guides?[-_ ]des[-_ ]tailles|gu[ií]a[-_ ]de[-_ ]tallas|guida[-_ ]alle[-_ ]taglie|maattabel/i;

const NOT_A_PAGE = /\.(?:js|css|json|png|jpe?g|webp|gif|svg|avif|woff2?|pdf|mp4)(?:$|\?)/i;

const BREADCRUMBS =
  '[class*="breadcrumb" i],[aria-label*="breadcrumb" i],[data-testid*="breadcrumb" i]';

const CATEGORY =
  /"(?:gender|department|categor\w{0,12}|lvl0)":\s?[[{]{0,2}\s?(?:"lvl0":\s?\[)?"([^"]{2,60})"/gi;

export function listDepartmentNames(html: string) {
  const $ = load(html);

  const inData = parseJsonLd($)
    .filter(node => node['@type'] === 'BreadcrumbList')
    .flatMap(node => listOf<PageNode>(node.itemListElement))
    .flatMap(step => [toText(step?.name), toText(step?.item)]);

  const shown = $(BREADCRUMBS)
    .toArray()
    .map(element => $(element).text().replace(/\s+/g, ' ').trim())
    .filter(text => text.length < 300);

  const code = html
    .replace(/\\?\\u0022/g, '"')
    .replace(/\\?\\u003A/g, ':')
    .replace(/\\?\\u005B/g, '[');

  const categories = new Set(
    [...code.replaceAll('\\u007B', '{').matchAll(CATEGORY)].map(([, name]) => name),
  );

  return [...inData, ...shown, [...categories].join(' ')].filter(name => name !== undefined);
}

export function findGuideLinks(
  html: string,
  pageUrl: string,
  type: GarmentType,
  department: Department,
): string[] {
  const $ = load(html);

  const links = $('a[href]')
    .toArray()
    .map(link => ({ address: $(link).attr('href')!, text: $(link).text().trim() }));

  const inCode = [...html.matchAll(/["']((?:https?:)?(?:\\?\/)[^"'\s<>]{1,250})["']/g)].map(
    ([, address]) => ({ address: address.replaceAll('\\/', '/'), text: '' }),
  );

  const found = new Map<string, number>();

  for (const { address, text } of [...links, ...inCode]) {
    if (!GUIDE_WORDS.test(address) && !(text.length < 60 && GUIDE_WORDS.test(text))) {
      continue;
    }

    const url = resolveAddress(address, pageUrl);
    if (!url || NOT_A_PAGE.test(url)) {
      continue;
    }

    const names = [text, decodePath(url)];
    const score = scoreSection(names, type);

    if (score >= 0 && isForDepartment(names, department) && !found.has(url)) {
      found.set(url, score);
    }
  }

  return [...found]
    .sort(([, a], [, b]) => b - a)
    .slice(0, MOST_LINKS)
    .map(([url]) => url);
}

function resolveAddress(address: string, pageUrl: string) {
  try {
    const url = new URL(address, pageUrl);
    url.hash = '';
    return /^https?:$/.test(url.protocol) && url.href !== pageUrl ? url.href : null;
  } catch {
    return null;
  }
}

export function decodePath(url: string) {
  const { pathname } = new URL(url);

  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}
