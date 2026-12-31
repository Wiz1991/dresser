import type { Env } from './bindings/prepare.ts';
import { nameVisitor } from './visitor.ts';
import { wakeUp } from './wake-up.ts';

export { Komoda } from './komoda.ts';

const getKomoda = ({ KOMODA }: Env) => KOMODA.getByName('home');

export default {
  fetch: (request: Request, env: Env) => getKomoda(env).fetch(nameVisitor(request, env)),

  scheduled: (_: ScheduledController, env: Env) =>
    wakeUp(() => getKomoda(env).fetch('http://komoda/healthz')),
};
