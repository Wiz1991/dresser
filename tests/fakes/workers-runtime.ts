import type { ImageProcessor } from '@komoda/image-processor/image-processor.ts';
import { makeBucket } from './bucket.ts';
import { workOnPicture } from './images.ts';
import { makeImages } from './make-images.ts';

let processor: Promise<ImageProcessor> | undefined;

async function startProcessor() {
  const { ImageProcessor } = await import('@komoda/image-processor/image-processor.ts');
  return new ImageProcessor({} as DurableObjectState, env);
}

const imageProcessor = new Proxy({} as ImageProcessor, {
  get:
    (_, name) =>
    async (...args: never[]) => {
      processor ??= startProcessor();
      const work = (await processor)[name as 'makeTile'] as (...args: never[]) => unknown;
      return structuredClone(await work.apply(await processor, args));
    },
});

export const env = {
  IMAGE_PROCESSOR: { getByName: () => imageProcessor },
  IMAGES: makeImages(workOnPicture),
  PICTURES: makeBucket(),
} as Partial<Cloudflare.Env> as Cloudflare.Env;

export class DurableObject {
  protected ctx: unknown;
  protected env: unknown;

  constructor(ctx: unknown, own: unknown) {
    this.ctx = ctx;
    this.env = own;
  }
}
