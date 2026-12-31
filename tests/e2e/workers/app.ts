import { env as bindings } from 'cloudflare:workers';
import { setImages } from '@komoda/pictures/cloudflare-images.ts';
import type { Env } from '@komoda/server/worker/bindings/prepare.ts';
import { Komoda as LiveKomoda } from '@komoda/server/worker/komoda.ts';
import live from '@komoda/server/worker/worker.ts';
import { askServer } from './ask-images-server.ts';
import { TEST_ROUTES } from './test-routes.ts';

export { Voice } from './voice.ts';

interface TestEnv extends Env {
  IMAGES_URL: string;
  CLOUDFLARE_BASE_URL: string;
}

export class Komoda extends LiveKomoda {
  constructor(ctx: DurableObjectState, env: TestEnv) {
    super(ctx, env);
    setImages(askServer(env.IMAGES_URL));

    const send = (mail: unknown) =>
      fetch(`${env.CLOUDFLARE_BASE_URL}/send`, { method: 'POST', body: JSON.stringify(mail) });

    Object.assign(bindings, { EMAIL: { send } });
  }

  async fetch(request: Request) {
    await this.ready;

    const url = new URL(request.url);
    const answer = TEST_ROUTES[url.pathname];

    return answer
      ? answer({ request, url, ctx: this.ctx, app: this.context! })
      : super.fetch(request);
  }
}

export default live;
