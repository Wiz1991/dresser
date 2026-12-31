import { checkHealth } from './check-health.ts';
import { nameVisitor } from './visitor.ts';

export { Komoda } from './komoda.ts';

const getKomoda = ({ KOMODA }: Cloudflare.Env) => KOMODA.getByName('home');

export default {
  fetch: (request: Request, env: Cloudflare.Env) => getKomoda(env).fetch(nameVisitor(request, env)),

  scheduled: (_: ScheduledController, env: Cloudflare.Env) =>
    checkHealth(() => getKomoda(env).fetch('http://komoda/healthz')),
};
