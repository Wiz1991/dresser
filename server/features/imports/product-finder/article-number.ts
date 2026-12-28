import { type Code, getProductCode } from '../product-code.ts';

const WITH_COLOUR = /^(\d{4}\/\d{3})(?:\/(\d{3}))?$/;

export function getArticle(number: string): string | undefined {
  const code = getProductCode(number);
  return code?.kind === 'zara' ? WITH_COLOUR.exec(code.code)?.[1] : code?.code;
}

export const getColourCode = ({ code }: Code): string | undefined => WITH_COLOUR.exec(code)?.[2];
