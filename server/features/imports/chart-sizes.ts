const NAMED_SIZES: Record<string, string> = {
  'EXTRA SMALL': 'XS',
  SMALL: 'S',
  MEDIUM: 'M',
  LARGE: 'L',
  'EXTRA LARGE': 'XL',
  'X-SMALL': 'XS',
  'X-LARGE': 'XL',
  '2XL': 'XXL',
  '3XL': 'XXXL',
};

const getShortSize = (size: string) => NAMED_SIZES[size] ?? size;

const getBareSize = (text: string) =>
  text
    .toUpperCase()
    .replace(/\b(?:SIZE|EU|EUR|UK|US|W|TAILLE|GRÖSSE|GRÖßE|GR)\b\.?:?/g, ' ')
    .replace(/^W(?=\d)/, '')
    .replace(/\s+/g, ' ')
    .trim();

const isWaistWithLeg = (size: string) => Number(size.slice(-2)) <= 38;

export function getSizeMatch(cell: string, size: string) {
  const inCell = getBareSize(cell);
  const requested = getBareSize(size);
  if (!inCell || !requested) {
    return 0;
  }
  if (getShortSize(inCell) === getShortSize(requested)) {
    return 3;
  }

  const [, waist] = /^(\d{2})\/(?:L\s?)?\d{2}$/.exec(inCell) ?? [];
  if (waist && isWaistWithLeg(inCell) && !requested.includes('/')) {
    return waist === requested ? 2 : 0;
  }

  const parts = inCell.split(/[\s/(),|]+/).map(getShortSize);
  if (parts.includes(getShortSize(requested))) {
    return 2;
  }

  const firstPart = getShortSize(requested.split(/[/\s(]/)[0]);
  return parts.length <= 3 && parts.includes(firstPart) ? 1 : 0;
}

export const isSize = (text: string) =>
  /^(?:size\s*)?(?:(?:EU|UK|US|EUR|W)?\s?\d{2,3}(?:\s?[/x]\s?(?:L\s?)?\d{2})?|\d?X{0,3}[SML](?:\s?\/\s?\d{2})?|[2-5]XL|XX?S|S\/M|M\/L|L\/XL|small|medium|large|x-?(?:small|large)|one size)(?:\s*\([^)]*\))?$/i.test(
    text.trim(),
  );
