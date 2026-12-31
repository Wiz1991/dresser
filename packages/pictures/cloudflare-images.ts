import { AppError } from '@komoda/domain/app-error.ts';
import { giveWay } from './give-way.ts';

export type AskImages = (
  file: Uint8Array,
  steps: ImageTransform[],
  output: ImageOutputOptions,
) => Promise<Buffer>;

const USED_UP = 9422;
export const used = { pictures: 0 };
let ask: AskImages | undefined;

export const setImages = (way: AskImages | undefined) => {
  ask = way;
};

export const askImages: AskImages = async (file, steps, output) => {
  if (!ask) {
    throw new AppError(503, 'no_pictures', 'Komoda can’t work on pictures right now.');
  }

  used.pictures++;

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

export const askBinding =
  (images: ImagesBinding): AskImages =>
  async (file, steps, output) => {
    let picture = images.input(new Blob([file as BlobPart]).stream());

    for (const step of steps) {
      picture = picture.transform(step);
    }

    const answer = (await picture.output(output)).response();
    return Buffer.from(await answer.arrayBuffer());
  };

export const askServer =
  (url: string): AskImages =>
  async (file, steps, output) => {
    const answer = await fetch(url, {
      method: 'POST',
      headers: { 'x-do': JSON.stringify({ steps, output }) },
      body: file as BodyInit,
    });

    if (!answer.ok) {
      throw new Error(await answer.text());
    }

    return Buffer.from(await answer.arrayBuffer());
  };
