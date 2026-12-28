import type { generateText } from 'ai';
import type { ModelRequest } from './ask.ts';

export const removeTracking = (text: string) =>
  text
    .replace(/\?utm_source=(?:openai|chatgpt\.com)&/g, '?')
    .replace(/[?&]utm_source=(?:openai|chatgpt\.com)(?![\w.])/g, '');

const isOnSite = (address: string, site: string) => {
  const host = URL.parse(address)?.hostname;
  return host === site || !!host?.endsWith(`.${site}`);
};

async function getTarget(address: string): Promise<string> {
  const link = URL.parse(address);
  const homes = ['https://vertexaisearch.cloud.google.com'];

  if (process.env.GEMINI_BASE_URL) {
    homes.push(new URL(process.env.GEMINI_BASE_URL).origin);
  }
  if (!link?.pathname.startsWith('/grounding-api-redirect/') || !homes.includes(link.origin)) {
    return address;
  }

  try {
    const response = await fetch(link, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
    await response.body?.cancel();
    const target = response.headers.get('location');
    return target && /^https?:/.test(target) ? target : address;
  } catch {
    return address;
  }
}

type Sources = Awaited<ReturnType<typeof generateText>>['sources'];

export async function resolveLinks(
  sources: Sources,
  targets: Map<string, string>,
  web: ModelRequest<unknown>['web'],
) {
  await Promise.all(
    sources.map(async source => {
      if (source.sourceType === 'url') {
        const target = removeTracking(await getTarget(source.url));
        targets.set(source.url, target);

        if (!web?.domains?.length || web.domains.some(site => isOnSite(target, site))) {
          web?.listed?.(target);
        }
      }
    }),
  );
}
