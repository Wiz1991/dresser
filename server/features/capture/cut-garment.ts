import { capitalise } from '../../../domain/clothes/names.ts';
import type { Item } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { type GarmentColour, measureGarmentColour } from './colour.ts';
import { EMPTY } from './cutout/find-garment.ts';
import { hasModel } from './cutout/model.ts';
import { createCutout } from './cutout.ts';

interface MeasuredGarment {
  item: Partial<Item>;
  ok: boolean;
  why?: string;
}

const NOT_INSTALLED = 'Background removal is not installed';
let isLogged = false;

export function reportNotInstalled({ log }: AppContext) {
  if (!isLogged) {
    isLogged = true;
    log.warn(`${NOT_INSTALLED}. Run: npm run models`);
  }

  return NOT_INSTALLED;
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
    const why = hasModel() ? 'Use a plain background' : reportNotInstalled(context);
    return { item: {}, ok: false, why };
  }

  const { image, confident: ok } = cutout;
  const colour = await measureGarmentColour(image).catch(() => null);
  const item = colour ? getColourFacts(colour, ok) : {};

  if (ok) {
    return { item, ok };
  }

  return { item, ok, why: hasModel() ? cutout.why : reportNotInstalled(context) };
}

async function findCutout(...asked: Parameters<typeof createCutout>) {
  try {
    return await createCutout(...asked);
  } catch (error) {
    if ((error as Error)?.message !== EMPTY) {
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
