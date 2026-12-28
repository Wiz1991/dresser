import { capitalise } from '../../../../domain/clothes/names.ts';

export interface Shop {
  name: string;
  own: boolean;
}

interface KnownShop extends Shop {
  hosts: string;
}

const SHOPS: KnownShop[] = (
  [
    ['Zara', 'zara', true],
    ['Uniqlo', 'uniqlo', true],
    ['H&M', 'hm', true],
    ['Arket', 'arket', true],
    ['COS', 'cos|cosstores', true],
    ['Weekday', 'weekday', true],
    ['& Other Stories', 'stories', true],
    ['Monki', 'monki', true],
    ['ASOS', 'asos', false],
    ['Zalando', 'zalando(?:-lounge)?', false],
    ['Nike', 'nike', true],
    ['Adidas', 'adidas', true],
    ['Mango', 'mango|mangooutlet', true],
    ['Massimo Dutti', 'massimodutti', true],
    ['Pull&Bear', 'pullandbear', true],
    ['Bershka', 'bershka', true],
    ['Stradivarius', 'stradivarius', true],
    ["Levi's", 'levi', true],
    ['Ralph Lauren', 'ralphlauren', true],
    ['END.', 'endclothing', false],
    ['Mr Porter', 'mrporter', false],
    ['Net-a-Porter', 'net-a-porter', false],
    ['SSENSE', 'ssense', false],
    ['Farfetch', 'farfetch', false],
    ['M&S', 'marksandspencer', false],
    ['Next', 'next', false],
    ['Muji', 'muji', true],
    ['Patagonia', 'patagonia', true],
    ['The North Face', 'thenorthface', true],
    ['New Balance', 'newbalance', true],
    ['Vans', 'vans', true],
    ['Converse', 'converse', true],
    ['Puma', 'puma', true],
    ['Gap', 'gap', true],
    ['Everlane', 'everlane', true],
    ['Reiss', 'reiss', true],
    ['Superdry', 'superdry', true],
    ['Urban Outfitters', 'urbanoutfitters', false],
    ['Abercrombie & Fitch', 'abercrombie', true],
    ['Tommy Hilfiger', 'tommy', true],
    ['Calvin Klein', 'calvinklein', true],
    ['Lacoste', 'lacoste', true],
    ['Carhartt WIP', 'carhartt-wip', true],
    ['Dr. Martens', 'drmartens', true],
    ['Birkenstock', 'birkenstock', true],
    ['Lululemon', 'lululemon', true],
    ['Gymshark', 'gymshark', true],
    ['Decathlon', 'decathlon', false],
    ['John Lewis', 'johnlewis', false],
    ['Selfridges', 'selfridges', false],
    ['About You', 'aboutyou', false],
    ['Boozt', 'boozt', false],
    ['Amazon', 'amazon', false],
    ['Vinted', 'vinted', false],
    ['Grailed', 'grailed', false],
    ['Depop', 'depop', false],
    ['eBay', 'ebay', false],
  ] satisfies [name: string, hosts: string, own: boolean][]
).map(([name, hosts, own]) => ({ name, hosts, own }));

const ORDINARY_WORDS = new Set(['Next', 'Gap', 'COS', 'END.']);
const HALF_ENDING = /^(?:co|com|org|net)$/;

const getRegisteredName = (host: string) => {
  const parts = host.split('.');
  const hasLongEnding = parts.length > 2 && HALF_ENDING.test(parts.at(-2)!);
  return parts.at(hasLongEnding ? -3 : -2) ?? host;
};

export function getShopByUrl(hostname: string): Shop & { known: boolean } {
  const host = hostname.toLowerCase();
  const registered = getRegisteredName(host);
  const shop = SHOPS.find(({ hosts }) => new RegExp(`^(?:${hosts})$`).test(registered));
  if (shop) {
    return { name: shop.name, own: shop.own, known: true };
  }

  const parts = host
    .replace(/^(?:www\d?|shop|store|m|mail|email|news|e|order|orders|info)\./, '')
    .split('.');
  const isNameBeforeEnding = parts.length > 2 && !HALF_ENDING.test(parts.at(-2)!);
  const name = isNameBeforeEnding ? parts.at(-2)! : parts[0];
  return { name: capitalise(name.replaceAll('-', ' ')), own: false, known: false };
}

export const findShopByName = (words: string): KnownShop | undefined =>
  SHOPS.find(({ name }) => {
    const pattern = name.replace('.', '\\.').replace("'", "'?");
    const flags = ORDINARY_WORDS.has(name) ? '' : 'i';
    return new RegExp(`(?<![\\w&])${pattern}(?!\\w)`, flags).test(words);
  });
