import type { Item } from '../../../../domain/types.ts';

const CLOTH: Partial<Record<Item['texture'], string>> = {
  rib: 'ribbed knit, every rib visible',
  cable: 'cable knit with raised cables',
  waffle: 'waffle knit with its small squares',
  cord: 'corduroy with its ridges',
  twill: 'twill with its fine diagonal lines',
  denim: 'denim with its weave and fading',
  oxford: 'oxford cloth with its fine basket weave',
  knit: 'knit with visible stitches',
  melange: 'marl, flecked with lighter and darker yarn',
  fleece: 'soft brushed fleece',
  leather: 'leather with its grain',
  satin: 'satin with a soft sheen',
  linen: 'linen with its uneven threads',
};

export const getClothWords = ({ texture }: Item): string => CLOTH[texture] ?? '';

export const hasRelief = (item: Item): boolean =>
  !!getClothWords(item) && item.texture !== 'leather' && item.texture !== 'satin';
