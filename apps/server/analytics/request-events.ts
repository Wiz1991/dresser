import { AppError } from '@komoda/domain/app-error.ts';
import type { FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import type { AppContext } from '../context.ts';
import { runAsUser } from '../current-user.ts';
import { isStorageUnavailable } from '../storage/storage.ts';
import { describeAction } from './action-details.ts';
import type { Properties } from './analytics.ts';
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
  'PATCH /api/settings': 'settings changed',
  'PATCH /api/items/:id': 'garment changed',
  'POST /api/items/bulk': 'garments changed together',
  'POST /api/items/:id/copy': 'garment copied',
  'POST /api/items/:id/cutout': 'cut-out ordered',
  'POST /api/flatlays/:id/choose': 'product picture chosen',
  'DELETE /api/flatlays/:id': 'product picture thrown away',
  'DELETE /api/tryon/:id': 'try-on thrown away',
  'POST /api/body/studio/:id/choose': 'studio photo chosen',
  'POST /api/consent/body': 'body photos allowed',
  'DELETE /api/consent/body': 'body photos withdrawn',
  'POST /api/style/read': 'own photos read for style',
  'DELETE /api/style/board': 'board unfollowed',
  'POST /api/piece': 'piece moved',
  'PATCH /api/outfits/:id': 'saved outfit changed',
  'DELETE /api/outfits/:id': 'saved outfit deleted',
  'PATCH /api/plans/:id': 'plan changed',
  'DELETE /api/plans/:id': 'plan deleted',
  'PATCH /api/trips/:id': 'trip changed',
  'DELETE /api/trips/:id': 'trip deleted',
  'POST /api/chat/pick': 'assistant choice answered',
  'POST /api/chat/stop': 'assistant stopped',
  'POST /api/machine/home': 'machine shared at home',
  'POST /api/machine/manual': 'machine manual read',
  'POST /api/machine/photo': 'machine photo read',
  'POST /api/machine/stop': 'wash stopped',
  'DELETE /api/watches/:id': 'price alert removed',
  'DELETE /api/push/subscribe': 'alerts switched off',
  'PUT /api/mail': 'mailbox connected',
  'DELETE /api/mail': 'mailbox disconnected',
  'DELETE /api/google/mail': 'google mail disconnected',
  'DELETE /api/google/calendar': 'google calendar disconnected',
  'POST /api/share-key': 'sharing from phone set up',
  'POST /api/restore': 'backup restored',
  'POST /api/restore/:upload': 'backup restored',
  'POST /api/logout': 'signed out',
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

export function addRequestEvents(context: AppContext) {
  const { app, analytics } = context;
  const details = new WeakMap<FastifyRequest, Properties>();

  const asSender = (request: FastifyRequest, work: () => void) =>
    request.me ? runAsUser(request.me, work) : work();

  app.addHook('preHandler', (request, _reply, done) => runAsTask(getAction(request), done));

  app.addHook('preHandler', async request => {
    const action = getAction(request);
    if (EVENTS[action] && analytics.isWanted) {
      details.set(request, describeAction(context, action, request));
    }
  });

  app.server.on('dresser:google', (part: string) =>
    analytics.capture('google connected', { part }),
  );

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
      asSender(request, () =>
        analytics.capture(event, { role: request.role, ...details.get(request) }),
      );
    }
  });
}
