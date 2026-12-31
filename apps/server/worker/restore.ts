export const RESTORE = '/_restore';

interface Keys {
  RESTORE_KEY?: string;
}

export function mayRestore({ headers }: Request, { RESTORE_KEY }: Keys) {
  return !!RESTORE_KEY && headers.get('x-restore-key') === RESTORE_KEY;
}

export async function restore({ method, url }: Request, ctx: DurableObjectState) {
  const { storage } = ctx;
  const to = new URL(url).searchParams.get('to');

  if (method !== 'POST' || !to) {
    return Response.json({ now: await storage.getCurrentBookmark() });
  }

  const time = Date.parse(to);
  const point = Number.isNaN(time) ? to : await storage.getBookmarkForTime(time);
  const undo = await storage.onNextSessionRestoreBookmark(point);
  setTimeout(() => ctx.abort('restored'), 200);

  return Response.json({ point, undo });
}
