import type { Env } from '../prepare.ts';

export { Hand } from './hand.ts';

export default {
  fetch: (request: Request, { TRY, HANDS }: Env) =>
    TRY && HANDS
      ? HANDS.getByName('hand').fetch(request)
      : new Response('Not open', { status: 404 }),
};
