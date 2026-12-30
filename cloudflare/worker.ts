import { handleAsNodeRequest } from 'cloudflare:node';
import { DurableObject } from 'cloudflare:workers';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AppContext } from '../server/context.ts';
import { asked } from './ask-home.ts';
import { bringIn, makeDatabaseFile, readyDatabaseFiles } from './database-file.ts';
import { answerFirst } from './give-way.ts';
import { holdUntilOpen } from './hold.ts';
import { isMove, mayMove, move } from './move-in.ts';
import {
  askBinding,
  askServer,
  used as pictures,
  setImages,
} from './pictures/cloudflare-images.ts';
import { setBucket } from './r2-files.ts';
import { used } from './stand-ins/better-sqlite3.ts';
import { setStorage } from './storage.ts';
import { nameVisitor } from './visitor.ts';

interface Env {
  KOMODA: DurableObjectNamespace<Komoda>;
  PICTURES?: R2Bucket;
  IMAGES?: ImagesBinding;
  IMAGES_URL?: string;
  TRY?: string;
  TRY_KEY?: string;
  MOVE_KEY?: string;
  COPY_KEY?: string;
  FORWARD_KEY?: string;
  DRESSER_URL?: string;
}

const IS_OPEN = 'isOpen';

let nextPort = 8080;

export class Komoda extends DurableObject<Env> {
  ready: Promise<void>;
  isOpen = false;
  context?: AppContext;
  port = nextPort++;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    setStorage(ctx.storage);
    setBucket(env.PICTURES);
    setImages(env.IMAGES_URL ? askServer(env.IMAGES_URL) : env.IMAGES && askBinding(env.IMAGES));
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
      DRESSER_CUTOUT_SIDE: '2200',
      TRUST_PROXY: '1',
    });

    mkdirSync('/tmp/data', { recursive: true });
    mkdirSync('/tmp/models/supertonic', { recursive: true });
    writeFileSync('/tmp/models/birefnet-lite.onnx', '');
    writeFileSync('/tmp/models/supertonic/vector_estimator.onnx', '');

    await readyDatabaseFiles();

    this.isOpen = !!this.env.TRY || !!(await this.ctx.storage.get(IS_OPEN));
    holdUntilOpen(this.isOpen);

    const { buildApp } = await import('../server/app.ts');
    this.context = await buildApp();

    const { app, jobs } = this.context;
    await app.listen({ port: this.port });
    jobs.start();
  }

  async fetch(request: Request) {
    await this.ready;

    const url = new URL(request.url);

    if (isMove(url)) {
      return mayMove(request, this.env) ? this.#move(request, url) : closed();
    }

    if (this.env.TRY && url.pathname === '/_busy') {
      const until = Number(url.searchParams.get('rounds'));
      let sum = 0;

      for (let round = 0; round < until; round++) {
        sum = (sum * 31 + round) % 1000003;
      }

      return Response.json({ sum });
    }

    if (this.env.TRY && url.pathname === '/_stop') {
      this.ctx.abort('stopped for a test');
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
      return Response.json({
        ...used,
        ...pictures,
        asked,
        databaseBytes: this.ctx.storage.sql.databaseSize,
      });
    }

    const answer = () => handleAsNodeRequest(this.port, request);
    return isQuick(request, url) ? answerFirst(answer) : answer();
  }

  async #move(request: Request, url: URL) {
    if (url.pathname !== '/_move/open') {
      const isTooLate = request.method === 'PUT' && this.isOpen && !this.env.TRY;
      return isTooLate ? new Response('Komoda is open here', { status: 409 }) : move(request, url);
    }

    if (request.method !== 'GET') {
      await this.ctx.storage.put(IS_OPEN, request.method === 'PUT');
      setTimeout(() => this.ctx.abort('opened or closed'), 200);
    }

    return Response.json({ isOpen: !!(await this.ctx.storage.get(IS_OPEN)) });
  }
}

const closed = () => new Response('Not open', { status: 403 });

const isQuick = ({ headers }: Request, { pathname }: URL) =>
  pathname.startsWith('/api/') && !/multipart|octet/.test(headers.get('content-type') ?? '');

export default {
  fetch(request: Request, env: Env) {
    if (env.TRY_KEY && request.headers.get('x-try-key') !== env.TRY_KEY) {
      return closed();
    }

    return env.KOMODA.getByName('home').fetch(nameVisitor(request, env));
  },
};
