import { askBinding, setImages } from '@komoda/pictures/cloudflare-images.ts';
import { connectImageProcessors } from './image-processors.ts';

export interface Env extends Cloudflare.Env {
  KOMODA: DurableObjectNamespace;
  IMAGE_PROCESSOR?: DurableObjectNamespace;
  IMAGES?: ImagesBinding;
  RESTORE_KEY?: string;
  FORWARD_KEY?: string;
  DRESSER_URL?: string;
}

export function prepare(env: Env) {
  setImages(env.IMAGES && askBinding(env.IMAGES));
  connectImageProcessors(findImageProcessors(env));

  Object.assign(process.env, {
    MODELS_DIR: '/tmp/models',
    NODE_ENV: 'production',
    DRESSER_CUTOUT_SIDE: '2200',
    DRESSER_PHOTOS_AT_ONCE: '6',
  });
}

function findImageProcessors({ IMAGE_PROCESSOR }: Env) {
  return (
    IMAGE_PROCESSOR &&
    ((place: number) => (task: ReadableStream) =>
      IMAGE_PROCESSOR.getByName(`processor-${place}`).fetch('http://processor/', {
        method: 'POST',
        body: task,
      }))
  );
}
