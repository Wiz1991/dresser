import { env as bindings } from 'cloudflare:workers';
import { Komoda as LiveKomoda } from '@komoda/server/worker/komoda.ts';
import live from '@komoda/server/worker/worker.ts';
import { connectImagesServer } from './connect-images-server.ts';
import { TEST_ROUTES } from './test-routes.ts';

export { Voice } from './voice.ts';

interface TestEnv extends Cloudflare.Env {
  IMAGES_URL: string;
  CLOUDFLARE_BASE_URL: string;
}

export class Komoda extends LiveKomoda {
  constructor(ctx: DurableObjectState, env: TestEnv) {
    super(ctx, env);

    const send = (mail: unknown) =>
      fetch(`${env.CLOUDFLARE_BASE_URL}/send`, { method: 'POST', body: JSON.stringify(mail) });

    Object.assign(bindings, { EMAIL: { send }, IMAGES: connectImagesServer(env.IMAGES_URL) });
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
