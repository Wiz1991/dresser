// Looking for clothes that go with what is owned, and what the person says about the finds.

import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import type { FindsInfo } from '../../../domain/types.ts';
import { toPublicTryOn } from '../../ai/abilities.ts';
import { requireSearch } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { rateLimit } from '../../http/route-options.ts';
import { orderFindTryOn } from '../pictures/try-on.ts';
import { lastRun, stopFinding } from './finds/finds.agent.ts';
import { FORGOTTEN, type Forgotten, lessonsFrom } from './finds/lessons.ts';
import { correctStyle, savedStyle } from './finds/style-from-pictures.ts';

const STATES = ['new', 'saved', 'hidden', 'bought'] as const;
const REFUSALS = ['style', 'colour', 'fit', 'price', 'have'] as const;
const SAID = { new: 'Changed', saved: 'Saved', hidden: 'Discarded', bought: 'Bought' };

const SearchBody = z.object({ only: z.string().max(60).optional() });
const AnswerBody = z.object({ state: z.enum(STATES), refused: z.enum(REFUSALS).optional() });
const StyleBody = z.object({ words: z.string().trim().max(600).nullable() });

function findsInfo(context: AppContext): FindsInfo {
  const { store } = context;
  const style = savedStyle(context);
  const last = lastRun(context);
  const lessons = lessonsFrom(store.getAll('deal'), store.getValue<Forgotten>(FORGOTTEN) ?? {});
  return {
    ...(style && {
      style: {
        words: style.corrected ?? style.summary,
        at: style.at,
        pieces: style.pieces.length,
        isCorrected: !!style.corrected,
      },
    }),
    lessons: lessons.map(({ key, words }) => ({ key, words })),
    ...(last && { last }),
  };
}

export function findsRoutes(context: AppContext) {
  const { app, store, jobs } = context;
  const done = () => ({ ok: true as const, rev: store.getRevision() });

  app.get('/api/finds', async () => ({ data: findsInfo(context) }));

  app.post('/api/deals/run', rateLimit(6, 10), async request => {
    const { only } = SearchBody.parse(request.body ?? {});
    requireSearch();
    if (jobs.getOpenJobs('deals.run').length) {
      throw new AppError(409, 'busy', 'Komoda is already looking.');
    }
    const search = { manual: true, askedAt: Date.now(), ...(only && { only }) };
    jobs.add('deals.run', search, { key: 'deals.run' });
    return done();
  });
  app.post('/api/deals/stop', async () => {
    stopFinding(context);
    return done();
  });

  /** 'hidden' is discarded. The whole record stays, so that it is never shown again and says something about taste. */
  app.patch<{ Params: { id: string } }>('/api/deals/:id', async request => {
    const { state, refused } = AnswerBody.parse(request.body);
    return store.change(() => {
      const {
        discarded,
        refused: refusedBefore,
        ...deal
      } = store.getOrFail('deal', request.params.id);
      const reason = refused ?? refusedBefore;
      return store.save('deal', {
        ...deal,
        state,
        ...(state === 'hidden' && {
          discarded: discarded ?? Date.now(),
          ...(reason && { refused: reason }),
        }),
      });
    }, SAID[state]);
  });

  /** The person wearing it. Asked for by hand: the first picture, or another one. */
  app.post<{ Params: { id: string } }>(
    '/api/deals/:id/tryon',
    rateLimit(30, 10),
    async request => ({
      data: toPublicTryOn(await orderFindTryOn(context, request.params.id)),
    }),
  );

  app.patch('/api/finds/style', async request =>
    correctStyle(context, StyleBody.parse(request.body).words),
  );
  app.delete<{ Params: { key: string } }>('/api/finds/lessons/:key', async request =>
    store.change(() => {
      const forgotten = store.getValue<Forgotten>(FORGOTTEN) ?? {};
      store.setValue(FORGOTTEN, { ...forgotten, [request.params.key]: Date.now() });
    }, 'Forgotten'),
  );
}
