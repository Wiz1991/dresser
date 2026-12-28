// What the Shortcut on an iPhone sends from the share menu: a link or a photo. It has no sign-in, only the key in its address, and that key opens nothing but this.
// The answers are plain sentences, because the Shortcut shows them as they are.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import type { AppContext, FeatureModule, Req } from '../../context.ts';
import { getCurrentUserId } from '../../current-user.ts';
import { parseWebUrl } from '../../http/safe-fetch.ts';
import { startDraft } from '../capture/drafts.routes.ts';
import { findLink } from '../imports/intake/shared-link.ts';
import { lookUp } from '../imports/lookup.routes.ts';
import { LIMITED } from '../imports/request-limits.ts';
import { watchPrice } from '../shop/watches.routes.ts';

/** Signed by Apple for whoever runs this server, and put into the data folder by them. scripts/shortcut.ts says how. */
const SHORTCUT = 'Komoda.shortcut';

const SharedText = z.object({
  text: z.string().trim().max(60_000).default(''),
  /** `own`: into the wardrobe. `want`: its price is followed. */
  to: z.enum(['own', 'want'], 'Choose Mine or Wanted.').default('own'),
});

export const shareRoutes: FeatureModule = context => {
  const { app, store, people, dir } = context;
  const shortcut = join(dir, SHORTCUT);

  app.get('/api/share-key', async () => ({
    data: { hasShortcut: existsSync(shortcut), key: people.shareKeys.getInfo(getCurrentUserId()) },
  }));
  app.post('/api/share-key', async () => {
    const key = people.shareKeys.create(getCurrentUserId());
    store.notifyScreens();
    return { data: { key } };
  });
  app.delete('/api/share-key', async () => {
    people.shareKeys.remove(getCurrentUserId());
    store.notifyScreens();
    return { ok: true };
  });

  // open: an iPhone fetches it with Safari, where nobody may be signed in. There is no key in it
  app.get(`/api/shortcut/${SHORTCUT}`, { config: { open: true } }, async (_request, reply) => {
    const file = await readFile(shortcut).catch(() => null);
    if (!file) {
      throw new AppError(404, 'not_found', 'There is no Shortcut on this server.');
    }
    return reply
      .type('application/octet-stream')
      .header('content-disposition', `attachment; filename="${SHORTCUT}"`)
      .send(file);
  });

  app.post(
    '/api/share/:key',
    { config: { ...LIMITED.config, byKey: true }, errorHandler: answerInWords },
    async (request, reply) => {
      const answer = request.isMultipart()
        ? await addPhoto(context, request)
        : addLink(context, SharedText.parse(request.body ?? {}));
      people.shareKeys.markUsed(getCurrentUserId());
      return reply.type('text/plain; charset=utf-8').send(answer);
    },
  );
};

function addLink(context: AppContext, { text, to }: z.infer<typeof SharedText>) {
  const link = findLink(text);
  if (!link) {
    throw new AppError(422, 'no_link', 'There is no link to a product in this.');
  }
  if (to === 'want') {
    parseWebUrl(link);
    watchPrice(context, { url: link });
    return 'Added to Wanted';
  }
  lookUp(context, text);
  return 'Added. Check it in Komoda under Add';
}

async function addPhoto(context: AppContext, request: Req) {
  const file = await request.file({ limits: { files: 1 } });
  const picture = await file?.toBuffer();
  if (!picture?.length) {
    throw new AppError(400, 'no_file', 'There is no photo in this.');
  }
  const { id } = await context.media.save(picture, 'front');
  startDraft(context, { front: id });
  return 'Photo added. Check it in Komoda under Add';
}

/** The sentence of an error, without the JSON that the app gets. */
function answerInWords(error: FastifyError, request: FastifyRequest, reply: FastifyReply) {
  reply.type('text/plain; charset=utf-8').serializer((body: { error: string }) => body.error);
  request.server.errorHandler(error, request, reply);
}
