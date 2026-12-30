import { handleAsNodeRequest } from 'cloudflare:node';
import { DurableObject } from 'cloudflare:workers';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AppContext } from '../server/context.ts';
import { asked } from './ask-home.ts';
import { bringIn, makeDatabaseFile, readyDatabaseFiles } from './database-file.ts';
import { setBucket } from './r2-files.ts';
import { used } from './stand-ins/better-sqlite3.ts';
import { setStorage } from './storage.ts';

interface Env {
  KOMODA: DurableObjectNamespace<Komoda>;
  PICTURES?: R2Bucket;
  IMAGES?: ImagesBinding;
  TRY?: string;
  TRY_KEY?: string;
}

const PORT = 8080;

export class Komoda extends DurableObject<Env> {
  ready: Promise<void>;
  context?: AppContext;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    setStorage(ctx.storage);
    setBucket(env.PICTURES);
    this.ready = ctx.blockConcurrencyWhile(() => this.#start());
  }

  async #start() {
    for (const [name, value] of Object.entries(this.env)) {
      if (typeof value === 'string') {
        process.env[name] = value;
      }
    }

    Object.assign(process.env, {
      DATA_DIR: '/tmp/data',
      MODELS_DIR: '/tmp/models',
      NODE_ENV: 'production',
    });

    mkdirSync('/tmp/data', { recursive: true });
    mkdirSync('/tmp/models/supertonic', { recursive: true });
    writeFileSync('/tmp/models/birefnet-lite.onnx', '');
    writeFileSync('/tmp/models/supertonic/vector_estimator.onnx', '');

    await readyDatabaseFiles();

    const { buildApp } = await import('../server/app.ts');
    this.context = await buildApp();

    const { app, jobs } = this.context;
    await app.listen({ port: PORT });
    jobs.start();
  }

  async fetch(request: Request) {
    await this.ready;

    const url = new URL(request.url);

    if (this.env.TRY && url.pathname === '/_busy') {
      const until = Number(url.searchParams.get('rounds'));
      let sum = 0;

      for (let round = 0; round < until; round++) {
        sum = (sum * 31 + round) % 1000003;
      }

      return Response.json({ sum });
    }

    if (this.env.TRY && url.pathname === '/_database') {
      return request.method === 'PUT'
        ? Response.json(bringIn(new Uint8Array(await request.arrayBuffer())))
        : new Response(makeDatabaseFile());
    }

    if (this.env.TRY && url.pathname === '/_picture') {
      const { steps, output } = JSON.parse(url.searchParams.get('do')!);
      let picture = this.env.IMAGES!.input(request.body!);

      for (const step of steps) {
        picture = picture.transform(step);
      }

      return (await picture.output(output)).response();
    }

    if (this.env.TRY && url.pathname === '/_file') {
      writeFileSync(join('/tmp/data', url.searchParams.get('name')!), await request.text());

      return new Response();
    }

    if (this.env.TRY && url.pathname === '/_sql') {
      const { text, values } = await request.json<{ text: string; values: unknown[] }>();

      return Response.json(this.ctx.storage.sql.exec(text, ...values).toArray());
    }

    if (this.env.TRY && url.pathname === '/_sign-in') {
      const { isAllowed } = await import('../server/features/session/addresses.ts');

      if (!isAllowed(url.searchParams.get('email')!)) {
        return new Response('not on the list', { status: 403 });
      }

      const { createOneTimeToken } = await import('../server/features/session/auth.ts');
      const token = await createOneTimeToken(this.context!.auth, url.searchParams.get('email')!);

      return new Response(
        `http://localhost/api/auth/magic-link/verify?token=${token}&callbackURL=%2F`,
      );
    }

    if (url.pathname === '/_used') {
      return Response.json({ ...used, asked, databaseBytes: this.ctx.storage.sql.databaseSize });
    }

    return handleAsNodeRequest(PORT, request);
  }
}

export default {
  fetch(request: Request, env: Env) {
    if (env.TRY_KEY && request.headers.get('x-try-key') !== env.TRY_KEY) {
      return new Response('Not open', { status: 403 });
    }

    return env.KOMODA.getByName('home').fetch(request);
  },
};
