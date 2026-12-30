import type { Files } from '../../../server/storage/storage.ts';
import { bringIn, makeDatabaseFile } from '../storage/database-file.ts';
import { readBucketSettings } from '../storage/r2-files.ts';

const PATH = '/_move/';
const FOLDERS = ['u/', 'removed/', 'deleted/'];

export function isMove(url: URL) {
  return url.pathname.startsWith(PATH);
}

interface Keys {
  MOVE_KEY?: string;
}

export function mayMove({ headers }: Request, { MOVE_KEY }: Keys) {
  return !!MOVE_KEY && headers.get('x-move-key') === MOVE_KEY;
}

export async function move(request: Request, url: URL): Promise<Response> {
  const files: Files = readBucketSettings();
  const what = url.pathname.slice(PATH.length);

  if (what === 'database') {
    return request.method === 'PUT'
      ? Response.json(bringIn(new Uint8Array(await request.arrayBuffer())))
      : new Response(makeDatabaseFile() as BodyInit);
  }

  if (what === 'files') {
    return Response.json((await Promise.all(FOLDERS.map(files.list))).flat());
  }

  const key = url.searchParams.get('key') ?? '';

  if (request.method === 'PUT') {
    return Response.json(await files.put(key, Buffer.from(await request.arrayBuffer())));
  }

  const file = await files.get(key);
  return file ? new Response(new Uint8Array(file)) : new Response('Not there', { status: 404 });
}
