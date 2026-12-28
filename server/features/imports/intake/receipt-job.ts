// Job draft.receipt: pictures (parts of one receipt), a PDF, a saved email or text. The draft that stands for the receipt gives way to one draft per garment.

import { NOT_KEPT } from '../../../../domain/clothes/kinds.ts';
import { capitalise } from '../../../../domain/clothes/names.ts';
import { AppError } from '../../../../domain/fail.ts';
import type { Draft } from '../../../../domain/types.ts';
import { hasAI } from '../../../ai/language.ts';
import type { AppContext } from '../../../context.ts';
import { findType, isUntracked } from '../../wardrobe/kind-words.ts';
import { askReceipt } from '../order-model.ts';
import { findOrderNumber, parseDate } from '../order-number.ts';
import { type Line, type Order } from '../order-types.ts';
import { findShopByName } from '../product/shops.ts';
import { markDraftFailed, updateDraft } from './drafts.ts';
import { getPdfText, parseMail, readOrderFromMessage, saveInlinePictures } from './mail-message.ts';
import { addLines } from './order-drafts.ts';
import { parseReceiptLines } from './receipt-lines.ts';
import { deleteUploads, readUpload, type Upload } from './uploads.ts';

/** What came out of the parts of a receipt so far. */
interface Reading {
  dresser: AppContext;
  made: Draft[];
  /** clothes were on it, new or not */
  hasLines: boolean;
  /** why nothing was added */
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
  // what was read must not be read again because of this
  await deleteUploads(context, files).catch(error => context.log.error(error));
  if (reading.made.length) {
    context.store.change(() => context.store.delete('draft', draftId));
    return;
  }
  markDraftFailed(
    context,
    draftId,
    reading.hasLines
      ? 'Everything on it is already here.'
      : reading.problem || 'No clothes were found on it. Try a sharper picture, or paste the text.',
  );
}

type Purchase = Parameters<typeof addLines>[1];
type Source = Parameters<typeof addLines>[2];
function add(reading: Reading, purchase: Purchase, source: Source) {
  reading.hasLines ||= purchase.lines.length > 0;
  reading.made.push(...addLines(reading.dresser, purchase, source));
}

/** Asks a model. Null when it could not help; an AI that is down is worth another try of the job. */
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

/* ---------- text ---------- */
/** `scan`: a PDF without words, which only a model can read. */
async function readWords(reading: Reading, text: string, scan?: Buffer) {
  const { currency } = reading.dresser.store.getSettings();
  const lines = parseReceiptLines(text, currency, shopIn(text));
  const found = {
    shop: shopIn(text),
    at: parseDate(text),
    lines,
    isSure: !scan && areClear(lines),
  };
  if (!found.isSure && hasAI()) {
    const answer = await askAbout(reading, scan && !text.trim() ? { pdfs: [scan] } : { text });
    if (answer?.said.kind === 'return' || answer?.said.kind === 'cancel') {
      reading.problem = 'That is a return, so nothing was added.';
      return;
    }
    if (answer) {
      found.lines = answer.lines;
      found.at ??= answer.at;
      found.shop ||= answer.said.shop ?? '';
      found.isSure = true;
    }
  }
  if (!found.lines.length && namesUnkeptThing(text)) {
    reading.problem ||= NOT_KEPT;
  }
  add(
    reading,
    { shop: found.shop, id: findOrderNumber(text), at: found.at ?? Date.now(), lines: found.lines },
    { from: 'receipt', doubt: !found.isSure },
  );
}

/** The rules read every line completely, so no model has to be asked. */
const areClear = (lines: Line[]) =>
  lines.length > 0 &&
  lines.every(line => findType(line.name) && line.price !== undefined && line.size);
/** Whether a line is about something Dresser does not keep. */
const namesUnkeptThing = (text: string) =>
  text.split('\n').some(line => isUntracked(line.replace(/[\d.,€£$]+/g, ' ')));

/** The shop stands at the top of a receipt, often in capitals and with its legal form. */
function shopIn(text: string) {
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

/* ---------- files ---------- */
async function readMail(reading: Reading, source: Buffer) {
  const mail = await parseMail(source);
  const order: Order = await readOrderFromMessage(reading.dresser, mail);
  if (order.kind === 'return' || order.kind === 'cancel') {
    reading.problem = 'That email is about a return, so nothing was added.';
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
  } else if (hasAI()) {
    await readWords(reading, '', pdf);
  } else {
    reading.problem =
      'That PDF is a scan without text, which this server cannot read. Paste the text instead.';
  }
}

/* ---------- pictures ---------- */
async function readPictures(reading: Reading, media: string[]) {
  const { dresser: context } = reading;
  if (!hasAI()) {
    reading.problem ||=
      'Pictures cannot be read on this server. Paste the text of the receipt instead.';
    return;
  }
  const images = await Promise.all(media.map(id => context.media.read(id)));
  const answer = await askAbout(reading, { images });
  if (answer) {
    const { said, lines, at } = answer;
    const shop = findShopByName(said.shop ?? '')?.name ?? said.shop ?? '';
    const id = said.orderId?.toUpperCase();
    add(reading, { shop, id, at: at ?? Date.now(), lines }, { from: 'receipt' });
  }
}

/** The receipt itself stays with its garments, as proof of purchase. */
function keepWithGarments({ dresser: context, made }: Reading, media: string[]) {
  for (const { id } of made) {
    updateDraft(context, id, ({ item }) => ({
      item: { ...item, photos: { ...item.photos, more: [...(item.photos?.more ?? []), ...media] } },
    }));
  }
}
