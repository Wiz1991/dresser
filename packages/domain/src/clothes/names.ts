import type { Item } from '../types.ts';
import { getTypeInfo } from './kinds.ts';

const PATTERN_WORDS: Record<string, string> = {
  stripe: 'striped ',
  check: 'checked ',
  print: 'printed ',
  colourblock: 'two-coloured ',
};

export const capitalise = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : '');

const lowercaseFirst = (text: string) =>
  text && !/^T-/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;

export const getKindName = (item: Pick<Item, 'type'>) => lowercaseFirst(getTypeInfo(item).label);

export const getShortName = (item: Item) =>
  `${lowercaseFirst(item.colour ?? '')} ${getKindName(item)}`.trim();

export const describeLook = (item: Item) => {
  if (item.look) {
    return item.look;
  }

  const pattern = item.pattern === 'plain' ? '' : PATTERN_WORDS[item.pattern];
  const brand = item.brand ? ` by ${item.brand}` : '';
  return capitalise(`${pattern}${getShortName(item)}${brand}`);
};

export const hasShopPicture = ({ photos }: Pick<Item, 'photos'>) => !!photos.shop && !photos.worn;
