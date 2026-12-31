import { handleAsNodeRequest } from 'cloudflare:node';
import { DurableObject } from 'cloudflare:workers';
import { mkdirSync, writeFileSync } from 'node:fs';
import { answerFirst } from '@komoda/pictures/give-way.ts';
import type { AppContext } from '../context.ts';
import { type Env, prepare } from './bindings/prepare.ts';
import { consoleLog } from './console-log.ts';
import { mayRestore, RESTORE, restore } from './restore.ts';
import { whenThereIsRoom } from './room.ts';

let nextPort = 8080;

export class Komoda extends DurableObject<Env> {
  ready: Promise<void>;
  context?: AppContext;
  port = nextPort++;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    prepare(env);
    this.ready = ctx.blockConcurrencyWhile(() => this.#start());
  }

  async #start() {
    mkdirSync('/tmp/models', { recursive: true });
    writeFileSync('/tmp/models/birefnet-lite.onnx', '');

    const { buildApp } = await import('../app.ts');
    this.context = await buildApp({ storage: this.ctx.storage, logTo: consoleLog });

    const { app, jobs } = this.context;
    await app.listen({ port: this.port });
    jobs.start();
  }

  async fetch(request: Request) {
    await this.ready;

    if (new URL(request.url).pathname === RESTORE) {
      return mayRestore(request, this.env)
        ? restore(request, this.ctx)
        : new Response('Not open', { status: 403 });
    }

    const answer = () => handleAsNodeRequest(this.port, request);
    return isQuick(request) ? answerFirst(answer) : whenThereIsRoom(getSize(request), answer);
  }
}

const getSize = ({ headers }: Request) => Number(headers.get('content-length')) || 0;

const isQuick = ({ headers, url }: Request) =>
  new URL(url).pathname.startsWith('/api/') &&
  !/multipart|octet/.test(headers.get('content-type') ?? '');
