const LETTER_SIZES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
const MAX_SIZES = 5;

export function listNeighbours(size: string | undefined): string[] {
  const name = (size ?? '').trim().toUpperCase();
  const at = LETTER_SIZES.indexOf(name === '2XL' ? 'XXL' : name);
  if (at >= 0) {
    return LETTER_SIZES.slice(Math.max(0, at - 1), at + 2);
  }

  const numbered = /^(W|EU|UK|US)?\s?(\d{1,2})(?:\s?[/X]\s?L?(\d{2}))?$/.exec(name);
  if (!numbered) {
    return name ? [size!.trim()] : [];
  }

  const [, system, digits, length] = numbered;
  const value = +digits;
  const step = findStep(system, value);

  return [value - step, value, value + step]
    .filter(number => number > 0)
    .map(number => `${system ? `${system} ` : ''}${number}${length ? `/${length}` : ''}`);
}

function findStep(system: string | undefined, value: number): number {
  const isEven = value >= 40 || system === 'EU' || (system === 'UK' && value < 24) || value < 20;
  return isEven ? 2 : 1;
}

const toBareSize = (size: string) =>
  size
    .toUpperCase()
    .replace(/^(?:W|EU|UK|US)\s?(?=\d)/, '')
    .replace(/^2XL$/, 'XXL')
    .replace(/\s/g, '');

function isSameSize(first: string, second: string): boolean {
  const hasBothLengths = first.includes('/') && second.includes('/');
  return first === second || (!hasBothLengths && first.split('/')[0] === second.split('/')[0]);
}

export function pickSizes(size: string | undefined, shopSizes: string[]): string[] {
  const near = listNeighbours(size);

  if (!shopSizes.length) {
    return near;
  }

  const inShop = shopSizes.filter(shopSize =>
    near.some(name => isSameSize(toBareSize(name), toBareSize(shopSize))),
  );
  if (inShop.length) {
    return inShop.slice(0, MAX_SIZES);
  }

  const from = Math.max(0, Math.floor((shopSizes.length - MAX_SIZES) / 2));
  return shopSizes.slice(from, from + MAX_SIZES);
}

export function parseSizes(text: string): string[] {
  const names = text
    .split(/[,;\n]+|\s{2,}|\s+(?:and|or)\s+/i)
    .flatMap(part => splitAtSpaces(part.trim()))
    .filter(Boolean)
    .map(name => (name.length < 5 ? name.toUpperCase() : name));

  return [...new Set(names)].slice(0, MAX_SIZES);
}

function splitAtSpaces(text: string): string[] {
  const isShortWords = /^[a-z\d]{1,4}(\s+[a-z\d]{1,4})+$/i.test(text);
  const isOneName = /^(eu|uk|us|w)\s|^one size$/i.test(text);
  return isShortWords && !isOneName ? text.split(/\s+/) : [text];
}
