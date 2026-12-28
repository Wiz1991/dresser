// What a garment is called in an instruction to a picture model: "navy striped shirt".
import { getKindName } from '../../../domain/clothes/names.ts';
import type { Item } from '../../../domain/types.ts';
import { toPlainText } from './plain-text.ts';

export const PATTERN: Record<Item['pattern'], string> = {
  plain: '',
  stripe: 'striped ',
  check: 'checked ',
  print: 'printed ',
  colourblock: 'colour-block ',
};

export function getGarmentName(item: Partial<Item> & Pick<Item, 'type'>): string {
  const colour = toPlainText(item.colour ?? '', 30).toLowerCase();
  const pattern = PATTERN[item.pattern ?? 'plain'] ?? '';
  return `${colour} ${pattern}${getKindName(item as Item)}`.trim();
}
