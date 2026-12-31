import { findType } from '@komoda/domain/words/kind-words.ts';
import { findPrices } from '@komoda/domain/words/price-words.ts';
import { type Cheerio, type CheerioAPI, load } from 'cheerio';
import { isPictureUrl } from '../product-pages/picture-address.ts';
import { getCodeFromUrl } from '../product-pages/product-address.ts';
import { readLines } from './order-line.ts';
import { isEnough } from './order-text.ts';
import type { Line } from './order-types.ts';
import { ALSO, LABEL } from './order-words.ts';

const getAllPictures = ($: CheerioAPI) => $('img').toArray();
type Element = ReturnType<typeof getAllPictures>[number];

const ADVERT = 'data-ad';
const MOST_HEADINGS = 25;
const MOST_PICTURES = 200;
const MOST_LEVELS_UP = 9;
const LEAST_PICTURE_SIZE = 48;

export function fromLayout(html: string): Line[] {
  const $ = load(html);

  $(
    'script,style,head,del,s,strike,[style*="line-through"],[style*="display:none"],[style*="display: none"]',
  ).remove();

  $('br').replaceWith('\n');
  $('td,th').append('\t');
  $('p,div,li,tr,h1,h2,h3,h4,h5,span').append('\n');
  markAdverts($);
  const besidePictures = getProductsBesidePictures($);
  return besidePictures.length ? besidePictures : getProductsInTables($);
}

function markAdverts($: CheerioAPI) {
  let isAdvert = false;
  let headingsTried = 0;

  for (const element of $('body *').toArray()) {
    if (isAdvert) {
      $(element).attr(ADVERT, '1');
      continue;
    }

    if (headingsTried < MOST_HEADINGS && ALSO.test(getOwnText($, element))) {
      headingsTried++;
      const after = $(element).nextAll().text() + $(element).parentsUntil('body').nextAll().text();
      isAdvert = findPrices(after).length > 0;
    }
  }
}

const getOwnText = ($: CheerioAPI, element: Element) =>
  $(element)
    .contents()
    .filter((_, node) => node.type === 'text')
    .text();

function getProductsBesidePictures($: CheerioAPI): Line[] {
  const pictures = getProductPictures($);
  const usedBlocks = new Set<Element>();
  const products: Line[] = [];

  for (const picture of pictures.slice(0, MOST_PICTURES)) {
    const found = getTextBeside($, picture, pictures);
    if (!found || usedBlocks.has(found.block)) {
      continue;
    }

    usedBlocks.add(found.block);
    const link = getLink($, picture, found.block);

    products.push({
      ...found.line,
      image: getAddress($, picture),
      ...(link && /^https?:/.test(link) && { url: link.replaceAll('&amp;', '&') }),
    });
  }

  return products;
}

const getProductPictures = ($: CheerioAPI) =>
  getAllPictures($).filter(picture => {
    const address = getAddress($, picture);

    return (
      !$(picture).attr(ADVERT) &&
      getShorterSide($, picture) >= LEAST_PICTURE_SIZE &&
      (address.startsWith('cid:') || isPictureUrl(address))
    );
  });

const getAddress = ($: CheerioAPI, picture: Element) =>
  ($(picture).attr('src') ?? $(picture).attr('data-src') ?? '').replaceAll('&amp;', '&');

function getShorterSide($: CheerioAPI, picture: Element) {
  const inStyle = /(?:^|;)\s*width:\s*(\d+)px/.exec($(picture).attr('style') ?? '')?.[1];
  const pixels = (size?: string) => (size && /^\d+$/.test(size) ? +size : 999);
  return Math.min(pixels($(picture).attr('width') ?? inStyle), pixels($(picture).attr('height')));
}

function getTextBeside($: CheerioAPI, picture: Element, pictures: Element[]) {
  const address = getAddress($, picture);
  const description = $(picture).attr('alt')?.trim();
  const isName = !!description && !!findType(description) && description.length < 90;

  const hasOtherPicture = (block: Cheerio<Element>) =>
    block
      .find('img')
      .toArray()
      .some(other => pictures.includes(other) && getAddress($, other) !== address);

  let best: { line: Line; block: Element } | null = null;
  let block = $(picture).parent();

  for (let level = 0; level < MOST_LEVELS_UP; level++, block = block.parent()) {
    if (!block.length || block.is('body') || hasOtherPicture(block)) {
      break;
    }

    const lines = getLinesIn(block);
    const line = readLines(lines) ?? (isName ? readLines([description, ...lines]) : null);
    if (!isEnough(line)) {
      continue;
    }
    if (!best || saysMore(line, best.line)) {
      best = { line, block: block[0] };
    }
    if (best.line.price !== undefined && best.line.size) {
      break;
    }
  }

  return best;
}

const getLinesIn = (block: Cheerio<Element>) =>
  block
    .text()
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);

const saysMore = (line: Line, before: Line) =>
  (line.price !== undefined && before.price === undefined) ||
  (line.size && !before.size) ||
  (line.colour && !before.colour);

const getLink = ($: CheerioAPI, picture: Element, block: Element) =>
  $(picture).closest('a').attr('href') ??
  $(block)
    .find('a')
    .toArray()
    .map(link => $(link).attr('href'))
    .find(address => address && getCodeFromUrl(address));

function getProductsInTables($: CheerioAPI): Line[] {
  return $('table')
    .toArray()
    .filter(table => !$(table).find('table').length && !$(table).attr(ADVERT))
    .flatMap(table => getProductsInRows(getRows($, table)));
}

const getRows = ($: CheerioAPI, table: Element) =>
  $(table)
    .find('tr')
    .toArray()
    .map(row =>
      $(row)
        .find('td,th')
        .toArray()
        .map(cell => $(cell).text().replace(/\s+/g, ' ').trim()),
    );

function getProductsInRows(rows: string[][]): Line[] {
  const headAt = rows.findIndex(
    row => row.filter(cell => LABEL.test(cell) && cell.length < 24).length > 1,
  );
  const head = rows[headAt] ?? [];
  const withLabel = (cell: string, column: number) =>
    cell && LABEL.test(head[column] ?? '') ? `${head[column]}: ${cell}` : cell;

  return rows
    .slice(headAt + 1)
    .map(row => readLines(row.map(withLabel)))
    .filter(isEnough)
    .filter(line => line.price !== undefined);
}
