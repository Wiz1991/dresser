import type { Fibre } from '@komoda/domain/types.ts';
import { parseCare } from '@komoda/domain/words/care-words.ts';
import { parseFibres } from '@komoda/domain/words/fabric-words.ts';
import { load } from 'cheerio';

const NOT_TEXT = 'script,style,noscript,svg,template,nav,header,footer,iframe';
const CLOSED = '[hidden],[aria-hidden="true"]';
const BLOCKS = 'p,div,li,tr,dt,dd,h1,h2,h3,h4,h5,h6,section,article,button,label,option';

export function getPageText(html: string, longest = 60_000, withClosed = false): string {
  const $ = load(html);
  $(withClosed ? NOT_TEXT : `${NOT_TEXT},${CLOSED}`).remove();
  $('br').replaceWith('\n');
  $('td,th').append(' \t');
  $(BLOCKS).append('\n').prepend('\n');

  return $('body')
    .text()
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ ?\n ?(?:\s*\n)*/g, '\n')
    .trim()
    .slice(0, longest);
}

const NOT_THE_FABRIC =
  /lining|futter|doublure|forro|fodera|pocket|trim|filling|padding|rib\b|sole|podszew|wype[łl]nieni|kiesze|[śs]ci[ąa]gacz|wyko[ńn]czeni|lam[óo]wk|podeszw|wy[śs]ci[óo][łl]k/i;

export function findFibres(text: string): Fibre[] {
  let spare: Fibre[] = [];

  for (const { index } of text.matchAll(/\d{1,3}(?:[.,]\d)?\s?%/g)) {
    const before = text.slice(Math.max(0, index - 45), index);
    const lead = before.trimEnd().split(/[\n;]/).at(-1)!.slice(-30) + ' ';
    const after = text.slice(index, index + 200);
    const inLine = parseFibres(lead + after.split('\n')[0]);
    const fibres = inLine.length ? inLine : parseFibres(lead + after);
    if (!fibres.length) {
      continue;
    }
    if (!NOT_THE_FABRIC.test(before)) {
      return fibres;
    }
    if (!spare.length) {
      spare = fibres;
    }
  }

  return spare;
}

export function findCare(text: string) {
  for (const { index } of text.matchAll(
    /wash|dry clean|wäsche|waschen|reinigung|lavage|lavar|lavare|lavable|(?<!\p{L})pra(?:ć|c|nie)(?!\p{L})|czyszczenie chemiczne/giu,
  )) {
    const care = parseCare(text.slice(Math.max(0, index - 120), index + 400));
    if (care) {
      return care;
    }
  }
}
