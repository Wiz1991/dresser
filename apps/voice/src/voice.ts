import { DurableObject } from 'cloudflare:workers';
import { type AwakeTime, countAwakeTime, hasTimeLeft, SLEEPS_AFTER } from './awake-time.ts';

const PORT = 8080;
const TRIES = 200;
const BETWEEN_TRIES = 200;
const SIZE = { vcpu: 1, memoryMib: 1024, diskMb: 4000 };

export class Voice extends DurableObject {
  #waking?: Promise<void>;

  async fetch(request: Request) {
    if (!this.#takeTime()) {
      return new Response('The voice has spoken enough this month', { status: 503 });
    }

    await this.#wake();
    const container = this.ctx.container!;
    await container.setInactivityTimeout(SLEEPS_AFTER);

    return request.method === 'POST'
      ? container.getTcpPort(PORT).fetch('http://voice/', { method: 'POST', body: request.body })
      : new Response();
  }

  #takeTime() {
    const { kv } = this.ctx.storage;
    const time = countAwakeTime(kv.get<AwakeTime>('awake'), Date.now());
    kv.put('awake', time);
    return hasTimeLeft(time);
  }

  #wake() {
    this.#waking ??= this.#start().finally(() => {
      this.#waking = undefined;
    });

    return this.#waking;
  }

  async #start() {
    const container = this.ctx.container!;

    if (!container.running) {
      const { voice } = container.images;
      container.start({ image: voice, instance: SIZE, enableInternet: false });
    }

    for (let left = TRIES; left; left--) {
      if (await isReady(container.getTcpPort(PORT))) {
        return;
      }

      await new Promise(resolve => setTimeout(resolve, BETWEEN_TRIES));
    }

    await container.destroy();
    throw new Error('The voice does not start');
  }
}

const isReady = (port: Fetcher) =>
  port.fetch('http://voice/').then(
    answer => answer.ok,
    () => false,
  );
