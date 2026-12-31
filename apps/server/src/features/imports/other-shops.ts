import type { Product } from '@komoda/documents/product-pages/product-types.ts';
import { getOriginalWording } from '@komoda/domain/clothes/wording.ts';
import type { Item } from '@komoda/domain/types.ts';
import type { AppContext } from '../../context.ts';
import { isSameColour } from '../capture/shade.ts';
import { type About, findAlone } from './gallery.ts';
import { downloadPictures } from './product/garment-pictures.ts';
import { findByLabel } from './product-finder/product-finder.agent.ts';

export async function findGarmentPictureElsewhere(
  context: AppContext,
  products: Product[],
  about: About,
): Promise<string | null> {
  for (const product of products) {
    const isListed = !!product.colours?.length;
    if (about.colour && !isListed && !isSameColour(about.colour, product.colour)) {
      continue;
    }

    const { all, sure } = await downloadPictures(product, about.colour);
    const alone = await findAlone(all, about, sure);
    if (sure && alone >= 0) {
      return (await context.media.save(all[alone], 'shop', { max: 2000 })).id;
    }
  }

  return null;
}

export async function findElsewhere(context: AppContext, item: Partial<Item>): Promise<Product[]> {
  const name = getOriginalWording(item, 'name');
  const colour = getOriginalWording(item, 'colour');
  if (!item.code || !colour) {
    return [];
  }

  const { exact, others } = await findByLabel(context, {
    style: item.code,
    colour,
    ...(item.brand && { brand: item.brand }),
    ...(name && { product: name }),
  });

  const known = getHost(item.url);

  return [exact, ...others].filter(
    product => !!product && getHost(product.url) !== known,
  ) as Product[];
}

const getHost = (url?: string) => (url && URL.canParse(url) ? new URL(url).host : undefined);
