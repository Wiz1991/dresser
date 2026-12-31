import { AppError } from '@komoda/domain/app-error.ts';
import type { FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import type { AppContext } from '../context.ts';
import { runAsUser } from '../current-user.ts';
import { isStorageUnavailable } from '../storage/storage.ts';
import { runAsTask } from './task.ts';

export const EVENTS: Record<string, string> = {
  'POST /api/agreement': 'signed up',
  'POST /api/drafts': 'photos added',
  'POST /api/lookup': 'link added',
  'POST /api/receipts': 'receipt added',
  'POST /api/capture/code': 'code scanned',
  'POST /api/capture/pieces': 'outfit photo read',
  'POST /api/mail/scan': 'mail searched',
  'POST /api/share/:key': 'shared from phone',
  'POST /api/drafts/:id/accept': 'garment added',
  'DELETE /api/drafts/:id': 'draft thrown away',
  'POST /api/items': 'garment typed in',
  'DELETE /api/items/:id': 'garment deleted',
  'POST /api/items/:id/flatlay': 'product picture ordered',
  'POST /api/items/:id/label': 'care label added',
  'POST /api/sample': 'sample wardrobe opened',
  'DELETE /api/sample': 'sample wardrobe removed',
  'POST /api/wear': 'outfit worn',
  'POST /api/wear/cancel': 'outfit cancelled',
  'POST /api/home': 'home outfit worn',
  'POST /api/return': 'came home',
  'POST /api/skip': 'outfit skipped',
  'POST /api/outfits': 'outfit saved',
  'POST /api/laundry/basket': 'basket changed',
  'POST /api/laundry/stain': 'stain marked',
  'POST /api/laundry/start': 'wash started',
  'POST /api/laundry/empty': 'machine emptied',
  'POST /api/laundry/dry': 'laundry dried',
  'POST /api/machine': 'machine set up',
  'POST /api/plans': 'plan made',
  'POST /api/trips': 'trip made',
  'POST /api/chat': 'assistant asked',
  'POST /api/chat/undo': 'assistant undone',
  'POST /api/voice': 'voice used',
  'POST /api/tryon': 'try-on ordered',
  'PATCH /api/tryon/:id': 'try-on kept',
  'POST /api/body/photos': 'body photo added',
  'POST /api/body/studio': 'studio photo ordered',
  'POST /api/style/advice': 'style advice asked',
  'POST /api/style/liked': 'liked looks added',
  'POST /api/style/board': 'board followed',
  'POST /api/deals/run': 'shops searched',
  'PATCH /api/deals/:id': 'find answered',
  'POST /api/watches': 'price alert set',
  'POST /api/fit/sizechart': 'size chart read',
  'POST /api/push/subscribe': 'alerts switched on',
  'POST /api/tablets/code': 'tablet code made',
  'GET /api/export': 'backup downloaded',
  'POST /api/undo/:token': 'change undone',
};

const LEAVING = 'DELETE /api/account';

const getAction = ({ method, routeOptions: { url } }: FastifyRequest) => `${method} ${url}`;

const isExpected = (error: Error & { statusCode?: number }) =>
  error instanceof AppError ||
  error instanceof ZodError ||
  isStorageUnavailable(error) ||
  (!!error.statusCode && error.statusCode < 500);

const getCode = (error: Error & { code?: string }) =>
  error instanceof ZodError ? 'invalid' : (error.code ?? error.name);

export function addRequestEvents({ app, analytics }: Pick<AppContext, 'app' | 'analytics'>) {
  const asSender = (request: FastifyRequest, work: () => void) =>
    request.me ? runAsUser(request.me, work) : work();

  app.addHook('preHandler', (request, _reply, done) => runAsTask(getAction(request), done));

  app.addHook('onError', async (request, _reply, error) => {
    const action = getAction(request);
    const event = EVENTS[action];

    asSender(request, () => {
      if (!isExpected(error)) {
        analytics.captureError(error, { action });
      }
      if (event) {
        analytics.capture('action failed', { action: event, code: getCode(error) });
      }
    });
  });

  app.addHook('onResponse', async (request, reply) => {
    const action = getAction(request);
    const event = EVENTS[action];

    if (reply.statusCode >= 400) {
      return;
    }

    if (action === LEAVING) {
      analytics.captureLeaving();
    } else if (event) {
      asSender(request, () => analytics.capture(event, { role: request.role }));
    }
  });
}
