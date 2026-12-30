import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AppContext } from '../../server/context.ts';
import type { Env } from '../bindings/prepare.ts';
import { used as pictures } from '../pictures/cloudflare-images.ts';
import { used } from '../stand-ins/better-sqlite3.ts';
import { bringIn, makeDatabaseFile } from './storage/database-file.ts';

interface Asked {
  request: Request;
  url: URL;
  env: Env;
  ctx: DurableObjectState;
  app: AppContext;
}

function keepBusy({ url }: Asked) {
  const rounds = Number(url.searchParams.get('rounds'));
  let sum = 0;

  for (let round = 0; round < rounds; round++) {
    sum = (sum * 31 + round) % 1000003;
  }

  return Response.json({ sum });
}

async function changePicture({ request, url, env }: Asked) {
  const { steps, output } = JSON.parse(url.searchParams.get('do')!);
  let picture = env.IMAGES!.input(request.body!);

  for (const step of steps) {
    picture = picture.transform(step);
  }

  return (await picture.output(output)).response();
}

async function runQuery({ request, ctx }: Asked) {
  const { text, values } = (await request.json()) as { text: string; values: unknown[] };

  return Response.json(ctx.storage.sql.exec(text, ...values).toArray());
}

async function createSignInLink({ url, app }: Asked) {
  const { isAllowed } = await import('../../server/features/session/addresses.ts');
  const address = url.searchParams.get('email')!;

  if (!isAllowed(address)) {
    return new Response('not on the list', { status: 403 });
  }

  const { createOneTimeToken } = await import('../../server/features/session/auth.ts');
  const token = await createOneTimeToken(app.auth, address);

  return new Response(`http://localhost/api/auth/magic-link/verify?token=${token}&callbackURL=%2F`);
}

export const TEST_ROUTES: Record<string, (asked: Asked) => Response | Promise<Response>> = {
  '/_busy': keepBusy,
  '/_picture': changePicture,
  '/_sql': runQuery,
  '/_sign-in': createSignInLink,
  '/_stop': ({ ctx }) => {
    ctx.abort('stopped for a test');

    return new Response();
  },
  '/_database': async ({ request }) =>
    request.method === 'PUT'
      ? Response.json(bringIn(new Uint8Array(await request.arrayBuffer())))
      : new Response(makeDatabaseFile() as BodyInit),
  '/_file': async ({ request, url }) => {
    writeFileSync(join('/tmp/data', url.searchParams.get('name')!), await request.text());

    return new Response();
  },
  '/_used': ({ ctx }) =>
    Response.json({ ...used, ...pictures, databaseBytes: ctx.storage.sql.databaseSize }),
};
