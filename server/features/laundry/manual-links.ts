import { load } from 'cheerio';

const MOST_LINKS = 3;

const IS_PDF = /\.pdf(?:$|[?#])|\/pdf\/|format=pdf/i;
const IS_MANUAL =
  /manual|instruction|user guide|bedienung|gebrauch|notice|mode d.emploi|istruzioni|handleiding|instrucciones/i;
const IS_SOMETHING_ELSE = /energy|label|install|quick|spare|declaration|warranty|fiche|datasheet/i;
const IS_ENGLISH = /english|\ben\b|en[-_]gb/i;

export const flattenText = (text: string) =>
  text
    .toUpperCase()
    .normalize('NFKD')
    .replace(/[^A-Z0-9]/g, '');

export function findManualLinks(html: string, pageUrl: string, model: string): string[] {
  const $ = load(html);
  const wanted = flattenText(model).slice(0, 6);

  const score = (text: string) =>
    (IS_MANUAL.test(text) ? 3 : 0) +
    (wanted && flattenText(text).includes(wanted) ? 2 : 0) +
    (IS_ENGLISH.test(text) ? 1 : 0) -
    (IS_SOMETHING_ELSE.test(text) ? 4 : 0);

  return $('a[href]')
    .toArray()
    .flatMap(link => {
      const address = $(link).attr('href')!;
      const url = URL.parse(address, pageUrl);
      if (!url || !/^https?:$/.test(url.protocol) || !IS_PDF.test(url.href)) {
        return [];
      }

      const text = `${$(link).text()} ${$(link).attr('title') ?? ''} ${address}`;
      return [{ url: url.href, score: score(text) }];
    })
    .filter(link => link.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MOST_LINKS)
    .map(({ url }) => url);
}
