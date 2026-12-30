import { DurableObject } from 'cloudflare:workers';
import { type Env, prepare } from '../bindings/prepare.ts';
import { takeTask } from './ask-hand.ts';

export class Hand extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    prepare(env);
  }

  async fetch(request: Request) {
    const reply = await takeTask(Buffer.from(await request.arrayBuffer()));
    return new Response(reply as BodyInit);
  }
}
