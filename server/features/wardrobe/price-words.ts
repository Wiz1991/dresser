export const HIGHEST_PRICE = 1e9;

const CURRENCIES: [RegExp, string][] = [
  [/£|\bgbp\b/i, 'GBP'],
  [/€|\beur\b|euro/i, 'EUR'],
  [/\bcad\b|ca\$|c\$/i, 'CAD'],
  [/\baud\b|au\$|a\$/i, 'AUD'],
  [/us\$|\$|\busd\b/i, 'USD'],
  [/\bchf\b|\bfr\.\s*\d/i, 'CHF'],
  [/\bsek\b/i, 'SEK'],
  [/\bdkk\b/i, 'DKK'],
  [/\bnok\b/i, 'NOK'],
  [/\bkr\b/i, 'SEK'],
  [/zł|\bpln\b/i, 'PLN'],
  [/¥|\bjpy\b|円/i, 'JPY'],
  [/\btry\b|₺/i, 'TRY'],
  [/\bczk\b|kč/i, 'CZK'],
];

const findCurrencyIn = (text: string) => CURRENCIES.find(([words]) => words.test(text))?.[1];

export function findCurrency(text = ''): string | undefined {
  const code = text.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : findCurrencyIn(text);
}

export const parseAmount = (text: string) => {
  const digits = text.replace(/[^\d.,]/g, '').replace(/^[.,]+|[.,]+$/g, '');
  const decimals = /[.,](\d{1,2})$/.exec(digits);
  const whole = (decimals ? digits.slice(0, decimals.index) : digits).replace(/[.,]/g, '');
  const fraction = decimals ? +decimals[1] / 10 ** decimals[1].length : 0;
  const value = +(whole || '0') + fraction;
  return Number.isFinite(value) ? value : NaN;
};

const MONEY =
  /(?:(?:£|€|(?:US|CA|AU|C|A)?\$|¥|₺|\b(?:GBP|EUR|USD|CAD|AUD|CHF|SEK|DKK|NOK|PLN|JPY)\b)\s?\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{1,2})?|(?<![\d/][.,]?)(?:\d{1,3}(?:(?:[.\s]\d{3})+|(?:,\d{3})+)(?!\d)|\d{1,6})(?:[.,]\d{1,2})?\s?(?:(?:£|€|\$|¥|₺)(?!\s?\d)|zł|kr\b|Kč|\b(?:GBP|EUR|USD|CAD|AUD|CHF|SEK|DKK|NOK|PLN|JPY)\b))/gi;

export const findPrices = (text: string) =>
  [...text.replace(/\u00a0/g, ' ').matchAll(MONEY)]
    .map(match => ({
      price: parseAmount(match[0]),
      currency: findCurrencyIn(match[0]),
      at: match.index,
      text: match[0],
    }))
    .filter(({ price }) => price > 0 && price <= HIGHEST_PRICE);
