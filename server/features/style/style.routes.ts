import { z } from 'zod';
import { AppError } from '../../../domain/app-error.ts';
import { requireAI } from '../../ai/language.ts';
import type { FeatureModule } from '../../context.ts';
import { rateLimit } from '../../http/route-options.ts';
import { addNotice, removeNotice } from '../notifications/notifications.ts';
import { createAdvice } from './advise.ts';
import {
  boardJobs,
  followBoard,
  getPictureOfLook,
  readBoardNow,
  unfollowBoard,
} from './board/follow-board.ts';
import { findSpots, measureColours, type Spots } from './colours-in-photo.ts';
import { clearLikedLooks, MOST_PICTURES, readLikedLooks } from './liked-looks.agent.ts';
import { readPhotos } from './read-photos.ts';

const BUSY = 'style:running';

export const styleRoutes: FeatureModule = context => {
  const { app, store, jobs, media } = context;
  const part = z.number().min(0).max(1);
  const spot = z.tuple([part, part]);

  jobs.on(
    'style.advice',
    async (p: { photos?: boolean }) => {
      await addNotice(context, {
        key: BUSY,
        kind: 'job',
        title: 'Working on your style advice',
        body: 'This takes about a minute.',
        link: '#you-style',
      });

      try {
        await createAdvice(context, p);
        removeNotice(context, 'style');
      } finally {
        removeNotice(context, BUSY);
      }
    },
    {
      tries: 2,
      retryOn: ['ai_down'],
      lane: 'deals',
      dead: (_p: unknown, why) => {
        removeNotice(context, BUSY);

        addNotice(context, {
          key: 'style',
          kind: 'job',
          title: 'No style advice this time',
          body: why,
          link: '#you-style',
        }).catch(() => {});
      },
    },
  );

  app.post('/api/style/colours', rateLimit(60, 10), async req => {
    const b = z
      .object({
        photo: z.string().max(60),
        points: z
          .object({
            skin: spot,
            hair: spot.optional(),
            eyes: spot.optional(),
            white: spot.optional(),
          })
          .optional(),
      })
      .parse(req.body);

    const bodyPhoto = store.getOrFail('bodyphoto', b.photo);
    const buf = await media.read(bodyPhoto.id);

    if (!b.points) {
      requireAI(context);
    }

    const found = b.points ? { at: b.points as Spots } : await findSpots(context, buf);

    return {
      data: {
        ...(await measureColours(buf, found.at)),
        points: found.at,
        ...('bald' in found && { bald: true }),
      },
    };
  });

  app.post('/api/style/read', rateLimit(10, 10), async () => {
    requireAI(context);
    return readPhotos(context);
  });

  app.post('/api/style/advice', rateLimit(6, 10), async req => {
    const b = z.object({ photos: z.boolean().optional() }).parse(req.body ?? {});
    requireAI(context);

    if (jobs.getOpenJobs('style.advice').length) {
      throw new AppError(409, 'busy', 'Komoda is already working on your advice.');
    }

    jobs.add('style.advice', { photos: !!b.photos }, { key: 'style.advice' });
    return { ok: true as const, rev: store.getRevision() };
  });

  app.post('/api/style/liked', rateLimit(10, 10), async req => {
    requireAI(context);
    const pictures: Buffer[] = [];

    for await (const file of req.files()) {
      pictures.push(await file.toBuffer());
    }

    if (!pictures.length) {
      throw new AppError(400, 'no_file', 'Choose a picture first.');
    }
    if (pictures.length > MOST_PICTURES) {
      throw new AppError(400, 'too_many', `Choose up to ${MOST_PICTURES} pictures at a time.`);
    }

    return readLikedLooks(context, pictures);
  });

  app.delete('/api/style/liked', async () => clearLikedLooks(context));

  boardJobs(context);

  app.post('/api/style/board', rateLimit(10, 10), async req => {
    const { link } = z.object({ link: z.string().trim().min(1).max(600) }).parse(req.body);
    requireAI(context);
    return followBoard(context, link);
  });

  app.post('/api/style/board/read', rateLimit(6, 10), async () => {
    requireAI(context);
    return readBoardNow(context);
  });

  app.delete('/api/style/board', async () => unfollowBoard(context));

  app.get<{ Params: { id: string } }>('/looks/:id', async (req, reply) => {
    const { type, body } = await getPictureOfLook(context, req.params.id);

    return reply
      .headers({
        'content-type': type,
        'cache-control': 'private, max-age=86400',
        vary: 'cookie',
      })
      .send(body);
  });

  app.delete('/api/style/advice', async () =>
    store.change(() => {
      store.setValue('advice', null);
    }, 'Advice deleted'),
  );
};
