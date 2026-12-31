import type { AppContext } from '@komoda/server/context.ts';

interface Asked {
  request: Request;
  url: URL;
  ctx: DurableObjectState;
  app: AppContext;
}

async function runQuery({ request, ctx }: Asked) {
  const { text, values } = (await request.json()) as { text: string; values: unknown[] };

  return Response.json(ctx.storage.sql.exec(text, ...values).toArray());
}

async function createSignInLink({ url, app }: Asked) {
  const { isAllowed } = await import('@komoda/server/features/session/addresses.ts');
  const address = url.searchParams.get('email')!;

  if (!isAllowed(address)) {
    return new Response('not on the list', { status: 403 });
  }

  const { createOneTimeToken } = await import('@komoda/server/features/session/auth.ts');
  const token = await createOneTimeToken(app.auth, address);

  return new Response(`http://localhost/api/auth/magic-link/verify?token=${token}&callbackURL=%2F`);
}

export const TEST_ROUTES: Record<string, (asked: Asked) => Response | Promise<Response>> = {
  '/_sql': runQuery,
  '/_sign-in': createSignInLink,
  '/_file': async ({ request, url, app }) => {
    const content = Buffer.from(await request.arrayBuffer());
    await app.media.files.put(url.searchParams.get('name')!, content);

    return new Response();
  },
};
