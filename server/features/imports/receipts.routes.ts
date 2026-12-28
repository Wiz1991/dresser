// Receipts and order emails that somebody uploads or pastes.
import type { MultipartFile } from '@fastify/multipart';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import type { AppContext } from '../../context.ts';
import { createDraft } from './intake/drafts.ts';
import { deleteUploads, saveUpload, type Upload } from './intake/uploads.ts';
import { LIMITED } from './request-limits.ts';

const LONGEST_TEXT = 200_000;
const TextBody = z.object({ text: z.string().max(LONGEST_TEXT) });

/** What a request brought, stored as far as it is files. */
interface Receipt {
  /** pictures of it */
  media: string[];
  files: Upload[];
  text: string;
}

export function receiptRoutes(context: AppContext) {
  const { app, store, jobs } = context;

  app.post('/api/receipts', LIMITED, async request => {
    const receipt: Receipt = { media: [], files: [], text: '' };
    try {
      if (request.isMultipart()) {
        await readForm(context, request, receipt);
      } else {
        receipt.text = TextBody.parse(request.body).text;
      }
      if (!receipt.media.length && !receipt.files.length && receipt.text.trim().length < 5) {
        throw new AppError(
          400,
          'empty',
          'Add a picture, a PDF, a saved email or the text of a receipt.',
        );
      }
    } catch (error) {
      await deleteUploads(context, receipt.files).catch(() => {});
      throw error;
    }
    const draft = createDraft(context, { from: 'receipt', step: 'Reading' });
    jobs.add('draft.receipt', { id: draft.id, ...receipt });
    return { ok: true, rev: store.getRevision(), data: draft };
  });
}

/** Fills `receipt` part by part, so that what was stored is known when a later part is refused. */
async function readForm(context: AppContext, request: FastifyRequest, receipt: Receipt) {
  for await (const part of request.parts()) {
    if (part.type === 'file') {
      await addFile(context, part, receipt);
    } else if (part.fieldname === 'text') {
      receipt.text = String(part.value ?? '').slice(0, LONGEST_TEXT);
    }
  }
}

async function addFile(context: AppContext, file: MultipartFile, receipt: Receipt) {
  const data = await file.toBuffer();
  if (!data.length) {
    return;
  }
  const name =
    (file.filename ?? 'the file').replace(/[^\p{L}\d ._-]/gu, '').slice(0, 80) || 'the file';
  if (data.subarray(0, 1024).includes('%PDF-')) {
    receipt.files.push(await saveUpload(context, data, name, 'pdf'));
  } else if (/\.eml$/i.test(name) || file.mimetype === 'message/rfc822') {
    receipt.files.push(await saveUpload(context, data, name, 'mail'));
  } else if (/^text\/plain/.test(file.mimetype) || /\.txt$/i.test(name)) {
    receipt.text += '\n' + data.toString('utf8').slice(0, LONGEST_TEXT);
  } else {
    receipt.media.push((await context.media.save(data, 'receipt', { max: 3000 })).id);
  }
}
