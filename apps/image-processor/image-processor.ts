import { DurableObject } from 'cloudflare:workers';
import { takeTask } from '@komoda/server/worker/bindings/image-processors.ts';
import { type Env, prepare } from '@komoda/server/worker/bindings/prepare.ts';

export class ImageProcessor extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    prepare(env);
  }

  async fetch(request: Request) {
    const reply = await takeTask(Buffer.from(await request.arrayBuffer()));
    return new Response(reply as BodyInit);
  }
}
