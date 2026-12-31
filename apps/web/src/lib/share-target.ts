const CACHE = 'dresser-shared';

interface Shared {
  text: string;
  photos: File[];
}

export async function takeSharedFiles(): Promise<Shared | null> {
  if (!('caches' in window) || !(await caches.has(CACHE))) {
    return null;
  }

  const cache = await caches.open(CACHE);
  const text = (await (await cache.match('/share/text'))?.text()) ?? '';
  const photos: File[] = [];

  for (let answer = await cache.match('/share/0'); answer; ) {
    const picture = await answer.blob();
    photos.push(new File([picture], `shared-${photos.length}`, { type: picture.type }));
    answer = await cache.match(`/share/${photos.length}`);
  }

  await caches.delete(CACHE);
  return { text, photos };
}

export const findLink = (text: string) => /https?:\/\/[^\s<>"']+/i.exec(text)?.[0];
