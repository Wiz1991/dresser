import { env as bindings } from 'cloudflare:workers';
import { ImageProcessor as LiveImageProcessor } from '@komoda/image-processor/image-processor.ts';
import { connectImagesServer } from './connect-images-server.ts';

export class ImageProcessor extends LiveImageProcessor {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env & { IMAGES_URL: string }) {
    super(ctx, env);
    Object.assign(bindings, { IMAGES: connectImagesServer(env.IMAGES_URL) });
  }
}

export default {
  fetch: () => new Response('Not open', { status: 404 }),
};
