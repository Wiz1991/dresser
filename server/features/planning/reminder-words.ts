import { listOf } from '../../../domain/text.ts';
import { getDaysBetween, getLocalDate } from '../../../domain/time.ts';
import type { Item } from '../../../domain/types.ts';

export const formatDay = (time: number, now: number) => {
  const days = getDaysBetween(now, time);
  if (days <= 0) {
    return 'today';
  }
  if (days === 1) {
    return 'tomorrow';
  }

  const format: Intl.DateTimeFormatOptions =
    days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' };

  return 'on ' + getLocalDate(time).toLocaleDateString('en-GB', format);
};

const PROPER_NAME =
  /^(Oxford|Chelsea|Breton|Harris|Aran|Fair Isle|Cuban|Hawaiian|Norwegian|Shetland|Panama|Derby|T-)/;

const lowercaseFirst = (text: string) =>
  PROPER_NAME.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);

export const getItemName = (item: Item) => {
  const name = lowercaseFirst(item.name);
  const colour = lowercaseFirst(item.colour ?? '');
  return colour && !name.toLowerCase().includes(colour.toLowerCase()) ? `${colour} ${name}` : name;
};

export const formatItems = (items: Item[]) =>
  items.length > 2
    ? `${items.length} things`
    : listOf(items.map(item => 'the ' + getItemName(item)));

export const getPronoun = (items: Item[]) =>
  items.length === 1 && !/s$/.test(items[0].name) ? 'it' : 'them';
