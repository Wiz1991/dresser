import type { AppError } from '@komoda/domain/app-error.ts';
import { capitalise } from '@komoda/domain/clothes/names.ts';
import type { Item } from '@komoda/domain/types.ts';
import type { GarmentColour } from '@komoda/garment-images/colour.ts';
import type { AppContext } from '../../context.ts';
import { cutOut, measureGarmentColour } from '../../image-processor.ts';

interface MeasuredGarment {
  item: Partial<Item>;
  ok: boolean;
  why?: string;
}

export async function cutGarment(context: AppContext, photo: string): Promise<string | undefined> {
  const cutout = await findCutout(await context.media.read(photo));
  if (!cutout) {
    return undefined;
  }

  return (await context.media.save(cutout.image, 'cut')).id;
}

export async function measureGarment(context: AppContext, photo: string): Promise<MeasuredGarment> {
  const cutout = await findCutout(await context.media.read(photo), { isQuick: true });

  if (!cutout) {
    return { item: {}, ok: false, why: 'Use a plain background' };
  }

  const { image, confident: ok, why } = cutout;
  const colour = await measureGarmentColour(image).catch(() => null);
  const item = colour ? getColourFacts(colour, ok) : {};
  return { item, ok, ...(!ok && { why }) };
}

async function findCutout(...asked: Parameters<typeof cutOut>) {
  try {
    return await cutOut(...asked);
  } catch (error) {
    if ((error as Partial<AppError> | null)?.code !== 'no_garment') {
      throw error;
    }

    return null;
  }
}

function getColourFacts(colour: GarmentColour, isSure: boolean): Partial<Item> {
  const { hex, name, second, pattern } = colour;
  const hasTwo = second && second.share > 0.35 && second.name !== name;

  return {
    hex,
    colour: capitalise(hasTwo ? `${name} and ${second.name}` : name),
    ...(pattern && { pattern }),
    src: { colour: isSure ? 'photo' : 'guess' },
  };
}
