import type { AskImages } from '@komoda/images/cloudflare-images.ts';

export function makeImages(work: AskImages): ImagesBinding {
  return {
    input(file) {
      const steps: ImageTransform[] = [];

      const picture: ReturnType<ImagesBinding['input']> = {
        transform(step) {
          steps.push(step);
          return picture;
        },

        async output(options) {
          const input = new Uint8Array(await new Response(file as BodyInit).arrayBuffer());
          const made = await work(input, steps, options);
          return { response: () => new Response(new Uint8Array(made)) };
        },
      };

      return picture;
    },
  };
}
