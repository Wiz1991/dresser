import type { Env } from '@komoda/server/worker/bindings/prepare.ts';

export { ImageProcessor } from './image-processor.ts';

export default {
  fetch: (request: Request, { TRY, IMAGE_PROCESSOR }: Env) =>
    TRY && IMAGE_PROCESSOR
      ? IMAGE_PROCESSOR.getByName('processor').fetch(request)
      : new Response('Not open', { status: 404 }),
};
