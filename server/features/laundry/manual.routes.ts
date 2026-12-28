// The manual of a machine: sending it as an address, a PDF or photos of its pages, and opening it.

import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import { requireAI } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { parseWebUrl } from '../../http/safe-fetch.ts';
import type { Media } from '../../storage/media.ts';
import { sendFile } from '../../storage/serve.ts';
import { getMachine, getManualFile, getNewManualFile } from './machine.ts';
import { createNoMachineError, getMachineKind, SLOW_ROUTE } from './machine-query.ts';
import { startReading } from './machine-readings.ts';

const Address = z.object({ url: z.string().max(2000), title: z.string().max(200).optional() });
const UPLOAD_LIMITS = { fileSize: 60 * 1024 * 1024, files: 12 };
const noManual = () => new AppError(404, 'not_found', 'There is no manual');

export function manualRoutes(context: AppContext) {
  const { app, media } = context;

  app.post('/api/machine/manual', SLOW_ROUTE, async request => {
    requireAI();
    const which = getMachineKind(request);
    if (!getMachine(context, which)) {
      throw createNoMachineError();
    }
    if (!request.isMultipart()) {
      const { url, title } = Address.parse(request.body);
      parseWebUrl(url);
      return startReading(context, which, { from: 'url', url, title });
    }
    const { pdf, title, photos } = await receiveManual(media, request);
    if (pdf) {
      await removeAll(media, photos);
      await media.files.put(getNewManualFile(context, which), pdf);
      return startReading(context, which, { from: 'file', title: title || 'Manual' });
    }
    return startReading(context, which, {
      from: 'photos',
      media: photos,
      title: 'Photos of the manual',
    });
  });

  app.get('/api/machine/manual', async (request, reply) => {
    const key = getManualFile(context, getMachineKind(request));
    const file = await media.files.head(key);
    if (!file) {
      throw noManual();
    }
    const open = async (span?: Parameters<typeof media.files.open>[1]) => {
      const opened = await media.files.open(key, span);
      if (!opened) {
        throw noManual();
      }
      return opened.stream;
    };
    return sendFile(
      request,
      reply,
      {
        type: 'application/pdf',
        etag: `${file.bytes}-${Math.round(file.at)}`,
        load: async () => ({ bytes: file.bytes, open }),
      },
      { 'content-disposition': 'inline; filename="manual.pdf"' },
    );
  });
}

/** Photos are saved as they come in. When something goes wrong none of them stays. */
async function receiveManual(media: Media, request: FastifyRequest) {
  const photos: string[] = [];
  let pdf: Buffer | undefined;
  let title = '';
  try {
    for await (const part of request.parts({ limits: UPLOAD_LIMITS })) {
      if (part.type !== 'file') {
        continue;
      }
      const data = await part.toBuffer();
      if (data.subarray(0, 1024).includes('%PDF-')) {
        pdf = data;
        title = (part.filename ?? '').replace(/\.pdf$/i, '').slice(0, 120);
      } else {
        const { id } = await media.save(data, 'manual', { max: 2600 });
        photos.push(id);
      }
    }
    if (!pdf && !photos.length) {
      throw new AppError(400, 'no_file', 'Choose a PDF or photos');
    }
  } catch (error) {
    await removeAll(media, photos);
    throw error;
  }
  return { pdf, title, photos };
}
async function removeAll(media: Media, ids: string[]) {
  for (const id of ids) {
    await media.remove(id);
  }
}
