export function getShopLink(address: string): string | undefined {
  try {
    const url = new URL(address);
    return /^https?:$/.test(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export const looksLikeLink = (text: string) => /\w\.\w/.test(text);

export function completeLink(text: string): string {
  const link = text.trim();
  return /^https?:/i.test(link) ? link : `https://${link}`;
}
