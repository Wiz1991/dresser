import { AppError } from './app-error.ts';

export function decodeUrl(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function parseWebUrl(raw: string): URL {
  let url: URL;

  try {
    url = new URL(raw.trim());
  } catch {
    throw new AppError(400, 'bad_url', 'This isn’t a web address.');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AppError(400, 'bad_url', 'Only http and https addresses can be opened.');
  }

  url.hash = '';
  return url;
}
