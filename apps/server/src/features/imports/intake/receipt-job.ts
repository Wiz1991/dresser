import { findOrderNumber, parseDate } from '@komoda/documents/orders/order-number.ts';
import { type Line, type Order, type OrderKind } from '@komoda/documents/orders/order-types.ts';
import { getMessageKind } from '@komoda/documents/orders/order-words.ts';
import { findShopByName } from '@komoda/documents/product-pages/shops.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { NOT_KEPT } from '@komoda/domain/clothes/kinds.ts';
import { capitalise } from '@komoda/domain/clothes/names.ts';
import type { Draft } from '@komoda/domain/types.ts';
import { findType, isUntracked } from '@komoda/domain/words/kind-words.ts';
import { hasAI } from '../../../ai/language.ts';
import type { AppContext } from '../../../context.ts';
import { askReceipt } from '../order-model.ts';
import { markDraftFailed, updateDraft } from './drafts.ts';
import { getPdfText, parseMail, readOrderFromMessage, saveInlinePictures } from './mail-message.ts';
import { addLines } from './order-drafts.ts';
import { parseReceiptLines } from './receipt-lines.ts';
import { deleteUploads, readUpload, type Upload } from './uploads.ts';

interface Reading {
  dresser: AppContext;
  made: Draft[];
  hasLines: boolean;
  problem: string;
}

interface ReceiptJob {
  id: string;
  media?: string[];
  files?: Upload[];
  text?: string;
}

export async function runReceipt(
  context: AppContext,
  { id: draftId, media = [], files = [], text }: ReceiptJob,
) {
  if (!context.store.get('draft', draftId)) {
    await deleteUploads(context, files);
    return;
  }

  const say = (step: string) => updateDraft(context, draftId, { step });
  const reading: Reading = { dresser: context, made: [], hasLines: false, problem: '' };

  if (text?.trim()) {
    say('Reading the text');
    await readWords(reading, text);
  }

  for (const file of files) {
    const data = await readUpload(context, file);

    if (data) {
      say(`Reading ${file.name}`);
      await (file.type === 'mail' ? readMail(reading, data) : readPdf(reading, data));
    }
  }

  if (media.length) {
    say(media.length > 1 ? `Reading ${media.length} pictures` : 'Reading the picture');
    await readPictures(reading, media);
    keepWithGarments(reading, media);
  }

  await deleteUploads(context, files).catch(error => context.log.error(error));

  if (reading.made.length) {
    context.store.change(() => context.store.delete('draft', draftId));
    return;
  }

  markDraftFailed(
    context,
    draftId,
    reading.hasLines
      ? 'You already have everything on this receipt.'
      : reading.problem ||
          'No clothes found on this receipt. Try a sharper picture, or paste the text.',
  );
}

type Purchase = Parameters<typeof addLines>[1];
type Source = Parameters<typeof addLines>[2];

function add(reading: Reading, purchase: Purchase, source: Source) {
  reading.hasLines ||= purchase.lines.length > 0;
  reading.made.push(...addLines(reading.dresser, purchase, source));
}

async function askAbout(reading: Reading, receipt: Parameters<typeof askReceipt>[1]) {
  try {
    return await askReceipt(reading.dresser, receipt);
  } catch (error) {
    if (!(error instanceof AppError) || error.code === 'ai_down') {
      throw error;
    }

    reading.problem = error.message;
    return null;
  }
}

const RETURN_POLICY = /\b(?:days|tage|jours|policy|without)\b/i;
const isTakenBack = (kind: OrderKind) => kind === 'return' || kind === 'cancel';

function refuseReturn(reading: Reading) {
  reading.problem = 'This is a return, so nothing was added.';
}

async function readWords(reading: Reading, text: string, scan?: Buffer) {
  const top = text.split('\n').slice(0, 6).join('\n');

  if (getMessageKind(top) === 'return' && !RETURN_POLICY.test(top)) {
    refuseReturn(reading);
    return;
  }

  const { currency } = reading.dresser.store.getSettings();
  const lines = parseReceiptLines(text, currency, getShopIn(text));

  const found = {
    shop: getShopIn(text),
    at: parseDate(text),
    lines,
    isSure: !scan && areClear(lines),
  };

  if (!found.isSure && hasAI(reading.dresser)) {
    const answer = await askAbout(reading, scan && !text.trim() ? { pdfs: [scan] } : { text });

    if (answer && isTakenBack(answer.said.kind)) {
      refuseReturn(reading);
      return;
    }

    if (answer) {
      found.lines = answer.lines;
      found.at ??= answer.at;
      found.shop ||= answer.said.shop ?? '';
      found.isSure = true;
    }
  }

  if (!found.lines.length && mentionsUntrackedItem(text)) {
    reading.problem ||= NOT_KEPT;
  }

  add(
    reading,
    { shop: found.shop, id: findOrderNumber(text), at: found.at, lines: found.lines },
    { from: 'receipt', doubt: !found.isSure },
  );
}

const areClear = (lines: Line[]) =>
  lines.length > 0 &&
  lines.every(line => findType(line.name) && line.price !== undefined && line.size);

const mentionsUntrackedItem = (text: string) =>
  text.split('\n').some(line => isUntracked(line.replace(/[\d.,€£$]+/g, ' ')));

function getShopIn(text: string) {
  const firstLines = text.split('\n').slice(0, 5);

  const atTop = firstLines
    .map(line => {
      const name = line
        .trim()
        .toLowerCase()
        .replace(/\s+(?:plc|ltd|limited|gmbh|retail)\b.*$/, '');

      return findShopByName(capitalise(name));
    })
    .find(Boolean);

  const shop = atTop ?? findShopByName(text.slice(0, 600)) ?? findShopByName(text);
  return shop?.name ?? '';
}

async function readMail(reading: Reading, source: Buffer) {
  const mail = await parseMail(source);
  const order: Order = await readOrderFromMessage(reading.dresser, mail);

  if (isTakenBack(order.kind)) {
    reading.problem = 'This email is about a return, so nothing was added.';
    return;
  }

  if (!order.lines.length) {
    await readWords(reading, `${mail.subject ?? ''}\n${mail.text ?? ''}`);
    return;
  }

  const pics = await saveInlinePictures(reading.dresser, mail, order.lines);
  add(reading, order, { from: 'mail', pics });
}

async function readPdf(reading: Reading, pdf: Buffer) {
  const text = await getPdfText(pdf).catch(() => '');

  if (text.replace(/\s/g, '').length > 40) {
    await readWords(reading, text);
  } else if (hasAI(reading.dresser)) {
    await readWords(reading, '', pdf);
  } else {
    reading.problem =
      'This PDF is a scan without text, which this server can’t read. Paste the text instead.';
  }
}

async function readPictures(reading: Reading, media: string[]) {
  const { dresser: context } = reading;

  if (!hasAI(context)) {
    reading.problem ||= 'This server can’t read pictures. Paste the text of the receipt instead.';

    return;
  }

  const images = await Promise.all(media.map(id => context.media.read(id)));
  const answer = await askAbout(reading, { images });

  if (answer && isTakenBack(answer.said.kind)) {
    refuseReturn(reading);
    return;
  }

  if (answer) {
    const { said, lines, at } = answer;
    const shop = findShopByName(said.shop ?? '')?.name ?? said.shop ?? '';
    const id = said.orderId?.toUpperCase();
    add(reading, { shop, id, at, lines }, { from: 'receipt' });
  }
}

function keepWithGarments({ dresser: context, made }: Reading, media: string[]) {
  for (const { id } of made) {
    updateDraft(context, id, ({ item }) => ({
      item: { ...item, photos: { ...item.photos, more: [...(item.photos?.more ?? []), ...media] } },
    }));
  }
}
