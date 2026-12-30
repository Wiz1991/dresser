import type { Files } from '../server/storage/storage.ts';
import { bringIn, makeDatabaseFile } from './database-file.ts';
import { readBucketSettings } from './r2-files.ts';

const PATH = '/_move/';

export function isMove(url: URL) {
  return url.pathname.startsWith(PATH);
}

interface Keys {
  MOVE_KEY?: string;
  COPY_KEY?: string;
}

export function mayMove({ headers, method }: Request, { MOVE_KEY, COPY_KEY }: Keys) {
  const key = headers.get('x-move-key');
  return !!key && (key === MOVE_KEY || (key === COPY_KEY && method === 'GET'));
}

export async function move(request: Request, url: URL): Promise<Response> {
  const files: Files = readBucketSettings();
  const what = url.pathname.slice(PATH.length);

  if (what === 'database') {
    return request.method === 'PUT'
      ? Response.json(bringIn(new Uint8Array(await request.arrayBuffer())))
      : new Response(makeDatabaseFile());
  }

  if (what === 'files') {
    return Response.json(await files.list('u/'));
  }

  const key = url.searchParams.get('key') ?? '';

  if (request.method === 'PUT') {
    return Response.json(await files.put(key, Buffer.from(await request.arrayBuffer())));
  }

  const file = await files.get(key);
  return file ? new Response(new Uint8Array(file)) : new Response('Not there', { status: 404 });
}
