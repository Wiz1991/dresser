import type { MultipartFile } from '@fastify/multipart';
import sharp from 'sharp';
import { AppError } from '../../../domain/app-error.ts';
import { hasAI } from '../../ai/language.ts';
import type { AppContext, FeatureModule, Req } from '../../context.ts';
import { readCode } from './codes.ts';
import { registerDraftJobs } from './draft-jobs.ts';
import { draftRoutes } from './drafts.routes.ts';
import { findPieces } from './find-pieces.ts';
import { itemPhotoRoutes } from './item-photos.routes.ts';
import { getUnusedPictures } from './unused-pictures.ts';

export const captureRoutes: FeatureModule = context => {
  checkRoutes(context);
  draftRoutes(context);
  registerDraftJobs(context);
  itemPhotoRoutes(context);
  getUnusedPictures(context);
};

function checkRoutes(context: AppContext) {
  const { app, log } = context;

  const unreadable = (error: unknown): never => {
    if (error instanceof AppError) {
      throw error;
    }

    const err = String((error as Error)?.message ?? error).slice(0, 160);
    log.info({ err }, 'picture not read');
    throw new AppError(415, 'bad_image', 'Use a JPEG, PNG or WebP picture');
  };

  app.post('/api/capture/code', async req => {
    const picture = await receivePicture(req);
    const code = await readCode(picture, 1300).catch(unreadable);
    return { data: code && { text: code.text, format: code.format } };
  });

  app.post('/api/capture/pieces', async req => {
    if (!hasAI(context)) {
      throw new AppError(409, 'no_ai', 'This server cannot look for clothes in a photo');
    }

    const picture = await receivePicture(req);
    await sharp(picture).metadata().catch(unreadable);
    return { data: await findPieces(context, picture) };
  });
}

async function receivePicture(req: Req): Promise<Buffer> {
  const file: MultipartFile | undefined = await req.file();
  if (!file) {
    throw new AppError(400, 'no_file', 'Choose a picture first');
  }

  return file.toBuffer();
}
