import { load } from 'cheerio';
import { getPageText } from '../product-pages/page-text.ts';
import { isPictureUrl } from '../product-pages/picture-address.ts';
import type { Message } from './order-types.ts';

export const LONGEST_TEXT = 40_000;

export function toModelText(message: Message): { text: string; pics: string[] } {
  if (!message.html) {
    return { text: message.text, pics: [] };
  }

  const pics: string[] = [];
  const $ = load(message.html);

  $('img').each((_, picture) => {
    const address = ($(picture).attr('src') ?? '').replaceAll('&amp;', '&');

    if (address.startsWith('cid:') || isPictureUrl(address)) {
      pics.push(address);
      const description = $(picture).attr('alt') ?? '';
      $(picture).replaceWith(`\n[picture ${pics.length}] ${description}\n`);
    }
  });

  return { text: getMessageText($.html()), pics };
}

export const getMessageText = (html: string) =>
  getPageText(html.replace(/<\/?(?:header|footer|nav)\b[^>]*>/gi, '<div>'), LONGEST_TEXT);
