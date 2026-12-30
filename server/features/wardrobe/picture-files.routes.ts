import type { FastifyReply } from 'fastify';
import { AppError } from '../../../domain/app-error.ts';
import type { AppContext, Req } from '../../context.ts';
import { ALSO_TABLETS } from '../../http/route-options.ts';
import { isMadeFromOthers } from '../../storage/media.ts';
import { type Served, sendFile } from '../../storage/serve.ts';
import { makeLoneGarment } from '../pictures/lone-garment.ts';
import { makeTile } from '../pictures/tile-picture.ts';

const TILE_WIDTH = 480;
const NEVER_ON_A_TABLET = ['body', 'tryon', 'receipt'];

export function addPictureRoutes({ app, store, media }: AppContext) {
  const maySee = (request: Req, picture: string) =>
    request.role === 'owner' ||
    (store.isVisibleOnTablet(picture) &&
      !NEVER_ON_A_TABLET.includes(media.getRow(picture)?.kind ?? ''));

  interface Asked {
    Params: { id: string };
    Querystring: { w?: string };
  }

  const send = (request: Req, reply: FastifyReply, id: string, picture: () => Served) => {
    if (!maySee(request, id)) {
      throw new AppError(403, 'owner_only', 'Only you can see this picture.');
    }

    return sendFile(request, reply, picture(), {
      'cache-control': 'private, max-age=31536000, immutable',
      vary: 'cookie',
    });
  };

  app.get<Asked>('/media/:id', ALSO_TABLETS, async (request, reply) => {
    const { id } = request.params;
    const width = request.query.w ? +request.query.w : undefined;
    return send(request, reply, id, () => media.getPicture(id, width));
  });

  app.get<Asked>('/media/:id/tile', ALSO_TABLETS, async (request, reply) => {
    const { id } = request.params;

    return send(request, reply, id, () =>
      media.showAs('tile', id, Number(request.query.w) || TILE_WIDTH, makeTile),
    );
  });

  app.get<Asked>('/media/:id/alone', ALSO_TABLETS, async (request, reply) => {
    const { id } = request.params;

    return send(request, reply, id, () =>
      media.showAs('alone', id, Number(request.query.w) || TILE_WIDTH, makeLoneGarment),
    );
  });

  app.post('/api/media', async request => {
    const file = await request.file();
    if (!file) {
      throw new AppError(400, 'no_file', 'Choose a picture first.');
    }

    media.requireRoom();
    const picture = await file.toBuffer();
    const field = file.fields.kind as { value?: unknown } | undefined;
    const kind = String(field?.value ?? 'photo').slice(0, 20);
    return { data: await media.save(picture, isMadeFromOthers(kind) ? 'photo' : kind) };
  });
}
