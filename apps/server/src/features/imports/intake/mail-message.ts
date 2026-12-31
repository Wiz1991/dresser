import { findOrderNumber } from '@komoda/documents/orders/order-number.ts';
import { type Line, type Message, type Order } from '@komoda/documents/orders/order-types.ts';
import { DAY } from '@komoda/domain/time.ts';
import { type ParsedMail, simpleParser } from 'mailparser';
import type { AppContext } from '../../../context.ts';
import { readDocument } from '../../../jobs/read-document.ts';
import { isStorageUnavailable } from '../../../storage/storage.ts';
import { parseOrder } from '../order-model.ts';
import { parseReceiptLines } from './receipt-lines.ts';

const LONGEST_HTML = 3e6;
const LONGEST_TEXT = 200_000;
const LARGEST_PDF = 10e6;
const MOST_PDFS = 3;

export const parseMail = (source: Buffer) =>
  simpleParser(source, { skipImageLinks: true, skipTextToHtml: true });

export function toMessage(mail: ParsedMail): Message {
  const sender = mail.from?.value[0];
  const sent = Number(mail.date ?? 0);
  const isDateBelievable = sent > 0 && sent < Date.now() + DAY;

  return {
    from: sender?.address ?? '',
    name: sender?.name || undefined,
    subject: (mail.subject ?? '').slice(0, 300),
    date: isDateBelievable ? sent : Date.now(),
    html: mail.html ? mail.html.slice(0, LONGEST_HTML) : undefined,
    text: (mail.text ?? '').slice(0, LONGEST_TEXT),
  };
}

export async function saveInlinePictures(
  context: AppContext,
  mail: ParsedMail,
  lines: Line[],
): Promise<Map<string, string>> {
  const saved = new Map<string, string>();

  for (const { image = '' } of lines) {
    const contentId = /^cid:(.+)$/i.exec(image)?.[1];
    const attachment =
      contentId &&
      mail.attachments.find(one => one.cid === contentId || one.contentId === `<${contentId}>`);
    if (!attachment || !attachment.contentType.startsWith('image/') || saved.has(image)) {
      continue;
    }

    try {
      saved.set(image, (await context.media.save(attachment.content, 'shop', { max: 2000 })).id);
    } catch (error) {
      if (isStorageUnavailable(error)) {
        throw error;
      }
    }
  }

  return saved;
}

export const getPdfText = (pdf: Buffer): Promise<string> =>
  readDocument('pdf', new Uint8Array(pdf));

export async function readOrderFromMessage(context: AppContext, mail: ParsedMail): Promise<Order> {
  const order = await parseOrder(context, toMessage(mail));
  if (order.kind !== 'order' || order.lines.length) {
    return order;
  }

  const pdfs = mail.attachments
    .filter(({ contentType, size }) => contentType === 'application/pdf' && size < LARGEST_PDF)
    .slice(0, MOST_PDFS);

  for (const pdf of pdfs) {
    const text = await getPdfText(pdf.content).catch(() => '');
    const { currency } = context.store.getSettings();
    const lines = text ? parseReceiptLines(text, currency, order.shop) : [];
    if (lines.length) {
      return { ...order, lines, id: order.id ?? findOrderNumber(text) };
    }
  }

  return order;
}
