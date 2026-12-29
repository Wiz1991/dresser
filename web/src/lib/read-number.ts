export function readNumber(text: string): number | undefined {
  const written = text.replace(/[^\d.,-]/g, '').replace(/^[.,]+(?!\d)|[.,]+$/g, '');
  const marks = written.match(/[.,]/g) ?? [];
  const last = marks.at(-1);
  const isSplit = marks.length > 1 && marks.every(mark => mark === last);
  const cut = isSplit || !last ? written.length : written.lastIndexOf(last);
  const whole = written.slice(0, cut).replace(/[.,]/g, '');
  const number = Number.parseFloat(`${whole}.${written.slice(cut + 1)}`);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

export function readPrice(text: string): number | undefined {
  const isThousands = /^\D*[1-9]\d{0,2}[.,]\d{3}\D*$/.test(text);
  return readNumber(isThousands ? text.replace(/[.,]/g, '') : text);
}

const PLAIN = String.raw`\d+[.,]?\d*|[.,]\d+`;
const IN_THOUSANDS = String.raw`\d{1,3}(?:[.,\s'’]\d{2,3})*[.,\s'’]\d{3}(?:[.,]\d*)?`;
const NUMBER = new RegExp(`^\\+?(\\D*?)(?:${IN_THOUSANDS}|${PLAIN})(?:[-–])?(\\D*)$`);
const UNIT =
  /^(?:\p{Sc}|%|cm|in|kg|min|zł|kč|kr\.?|ft|lei|lv|лв\.?|din\.?|дин\.?|rs\.?|r\$|руб\.?|[a-z]{2}\$)?$/iu;
const CURRENCIES = new Set(Intl.supportedValuesOf('currency'));

const isUnit = (text: string) => UNIT.test(text) || CURRENCIES.has(text.toUpperCase());

export function isNumber(text: string) {
  const [, before, after] = text.trim().match(NUMBER) ?? [];
  return before !== undefined && isUnit(before.trim()) && isUnit(after.trim());
}
