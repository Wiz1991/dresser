import { env } from 'cloudflare:workers';
import { AppError } from '@komoda/domain/app-error.ts';
import { giveWay } from './give-way.ts';

export type AskImages = (
  file: Uint8Array,
  steps: ImageTransform[],
  output: ImageOutputOptions,
) => Promise<Buffer>;

const USED_UP = 9422;

export const askImages: AskImages = async (file, steps, output) => {
  try {
    const picture = await ask(file, steps, output);
    await giveWay();
    return picture;
  } catch (error) {
    if ((error as { code?: number }).code === USED_UP) {
      throw new AppError(503, 'no_pictures', 'Komoda can’t take more pictures this month.');
    }

    throw error;
  }
};

const ask: AskImages = async (file, steps, output) => {
  let picture = env.IMAGES.input(new Blob([file as BlobPart]).stream());

  for (const step of steps) {
    picture = picture.transform(step);
  }

  const answer = (await picture.output(output)).response();
  return Buffer.from(await answer.arrayBuffer());
};
