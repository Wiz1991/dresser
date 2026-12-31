import { handleAsNodeRequest } from 'cloudflare:node';
import { DurableObject } from 'cloudflare:workers';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerFirst } from '@komoda/pictures/give-way.ts';
import type { AppContext } from '../context.ts';
import { connectImageProcessors } from './bindings/image-processors.ts';
import { type Env, prepare } from './bindings/prepare.ts';
import { consoleLog } from './console-log.ts';
import { holdUntilOpen } from './hold.ts';
import { isMove, mayMove, move } from './move/move-in.ts';
import { whenThereIsRoom } from './room.ts';
import { readyDatabaseFiles } from './storage/database-file.ts';
import { forgetFilesInDatabase } from './storage/files-in-database.ts';
import { readBucketSettings, setBucket } from './storage/r2-files.ts';
import { setStorage } from './storage/storage.ts';
import { TEST_ROUTES } from './test-routes.ts';
import { nameVisitor } from './visitor.ts';
import { wakeUp } from './wake-up.ts';

const IS_OPEN = 'isOpen';
const SHORTCUT = 'Komoda.shortcut';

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
    prepare(env);
    connectImageProcessors(findImageProcessors(env));
    this.ready = ctx.blockConcurrencyWhile(() => this.#start());
  }

  async #start() {
    mkdirSync('/tmp/data', { recursive: true });
    mkdirSync('/tmp/models/supertonic', { recursive: true });
    writeFileSync('/tmp/models/birefnet-lite.onnx', '');
    writeFileSync('/tmp/models/supertonic/vector_estimator.onnx', '');

    await readyDatabaseFiles();
    await placeShortcut();

    this.isOpen = !!this.env.TRY || !!(await this.ctx.storage.get(IS_OPEN));
    holdUntilOpen(this.isOpen);

    if (this.env.PICTURES && !this.isOpen) {
      forgetFilesInDatabase();
    }

    const { buildApp } = await import('../app.ts');
    this.context = await buildApp({ logTo: consoleLog });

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

    if (this.env.TRY && TEST_ROUTES[url.pathname]) {
      return TEST_ROUTES[url.pathname]({
        request,
        url,
        env: this.env,
        ctx: this.ctx,
        app: this.context!,
      });
    }

    const answer = () => handleAsNodeRequest(this.port, request);
    return isQuick(request, url) ? answerFirst(answer) : whenThereIsRoom(getSize(request), answer);
  }

  async #move(request: Request, url: URL) {
    if (url.pathname === '/_move/restore') {
      return this.#restore(request, url.searchParams.get('to') ?? '');
    }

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

  async #restore({ method }: Request, to: string) {
    const { storage } = this.ctx;
    const time = Date.parse(to);

    if (method !== 'POST' || !to) {
      return Response.json({ now: await storage.getCurrentBookmark() });
    }

    const point = Number.isNaN(time) ? to : await storage.getBookmarkForTime(time);
    const undo = await storage.onNextSessionRestoreBookmark(point);
    setTimeout(() => this.ctx.abort('restored'), 200);
    return Response.json({ point, undo });
  }
}

function findImageProcessors({ IMAGE_PROCESSOR, IMAGE_PROCESSOR_URLS }: Env) {
  if (IMAGE_PROCESSOR_URLS) {
    const addresses = IMAGE_PROCESSOR_URLS.split(',');

    return (place: number) => (task: ReadableStream) =>
      fetch(addresses[place % addresses.length], { method: 'POST', body: task });
  }

  return (
    IMAGE_PROCESSOR &&
    ((place: number) => (task: ReadableStream) =>
      IMAGE_PROCESSOR.getByName(`processor-${place}`).fetch('http://processor/', {
        method: 'POST',
        body: task,
      }))
  );
}

async function placeShortcut() {
  const shortcut = await readBucketSettings().get(SHORTCUT);

  if (shortcut) {
    writeFileSync(join('/tmp/data', SHORTCUT), shortcut);
  }
}

const closed = () => new Response('Not open', { status: 403 });

const getSize = ({ headers }: Request) => Number(headers.get('content-length')) || 0;

const isQuick = ({ headers }: Request, { pathname }: URL) =>
  pathname.startsWith('/api/') && !/multipart|octet/.test(headers.get('content-type') ?? '');

const getKomoda = ({ KOMODA }: Env) => KOMODA.getByName('home');

export default {
  fetch(request: Request, env: Env) {
    if (env.TRY_KEY && request.headers.get('x-try-key') !== env.TRY_KEY) {
      return closed();
    }

    return getKomoda(env).fetch(nameVisitor(request, env));
  },

  scheduled: (_: ScheduledController, env: Env) =>
    wakeUp(() => getKomoda(env).fetch('http://komoda/healthz')),
};
