import { makeBucket } from './bucket.ts';

export const env: Cloudflare.Env = { PICTURES: makeBucket() };

export class DurableObject {
  protected ctx: unknown;
  protected env: unknown;

  constructor(ctx: unknown, own: unknown) {
    this.ctx = ctx;
    this.env = own;
  }
}
