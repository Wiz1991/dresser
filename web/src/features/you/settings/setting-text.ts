export function getHost(address: string) {
  try {
    return new URL(address).host;
  } catch {
    return address;
  }
}

export function formatBytes(bytes: number) {
  if (bytes < 1e6) {
    return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
  }

  return bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`;
}

export const readShopDomain = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/^.*@|^https?:\/\/(www\.)?|^www\.|\/.*$/g, '');
