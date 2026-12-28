// The cut-out of a photo with its colour, ready to store.
import { capitalise } from '../../../domain/clothes/names.ts';
import type { Item } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { type GarmentColour, measureGarmentColour } from './colour.ts';
import { EMPTY } from './cutout/find-garment.ts';
import { hasModel } from './cutout/model.ts';
import { createCutout } from './cutout.ts';

interface CutGarment {
  item: Partial<Item>;
  ok: boolean;
  /** what to do about it when it is not */
  why?: string;
}

const NOT_INSTALLED = 'Background removal is not installed';
let isLogged = false;
/** Taking the photo again would not help then. The person hears what is missing, the log how to get it. */
export function reportNotInstalled({ log }: AppContext) {
  if (!isLogged) {
    isLogged = true;
    log.warn(`${NOT_INSTALLED}. Run: npm run models`);
  }
  return NOT_INSTALLED;
}

/** Only to measure the colour and to draw from: nobody sees it. */
export async function cutGarment(context: AppContext, photo: string): Promise<CutGarment> {
  const { media } = context;
  const file = await media.read(photo);
  const cut = await createCutout(file).catch(error => {
    if ((error as Error)?.message !== EMPTY) {
      throw error;
    }
    return null; // the rest of the draft is still good
  });
  if (!cut) {
    const why = hasModel() ? 'Use a plain background' : reportNotInstalled(context);
    return { item: {}, ok: false, why };
  }
  const { image, confident } = cut;
  const { id } = await media.save(image, 'cut');
  const colour = await measureGarmentColour(image).catch(() => null);
  const item: Partial<Item> = {
    photos: { cut: id },
    ...(colour && colourFacts(colour, confident)),
  };
  if (confident) {
    return { item, ok: true };
  }
  return { item, ok: false, why: hasModel() ? cut.why : reportNotInstalled(context) };
}

function colourFacts(colour: GarmentColour, isSure: boolean): Partial<Item> {
  const { hex, name, second, pattern } = colour;
  const hasTwo = second && second.share > 0.35 && second.name !== name;
  return {
    hex,
    colour: capitalise(hasTwo ? `${name} and ${second.name}` : name),
    ...(pattern && { pattern }),
    src: { colour: isSure ? 'photo' : 'guess' },
  };
}
