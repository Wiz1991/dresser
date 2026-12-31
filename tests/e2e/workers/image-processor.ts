import { ImageProcessor as LiveImageProcessor } from '@komoda/image-processor/image-processor.ts';
import { setImages } from '@komoda/pictures/cloudflare-images.ts';
import type { Env } from '@komoda/server/worker/bindings/prepare.ts';
import { askServer } from './ask-images-server.ts';

export class ImageProcessor extends LiveImageProcessor {
  constructor(ctx: DurableObjectState, env: Env & { IMAGES_URL: string }) {
    super(ctx, env);
    setImages(askServer(env.IMAGES_URL));
  }
}

export default {
  fetch: () => new Response('Not open', { status: 404 }),
};
