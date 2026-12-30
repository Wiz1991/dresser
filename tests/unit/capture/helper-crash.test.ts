import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import type { Ask } from '../../../server/features/capture/cutout/helper-process.ts';
import { createCutout, stopCutout } from '../../../server/features/capture/cutout.ts';

const { started } = vi.hoisted(() => ({ started: [] as { isPlain: boolean }[] }));

class FakeHelper extends EventEmitter {
  isPlain: boolean;
  isDead = false;

  constructor(isPlain: boolean) {
    super();
    this.isPlain = isPlain;
  }

  ref() {}
  unref() {}

  kill() {
    if (!this.isDead) {
      this.isDead = true;
      setTimeout(() => this.emit('exit'));
    }
  }

  send({ id, photo }: Ask) {
    setTimeout(() => {
      if (!this.isPlain) {
        this.kill();
      } else if (!this.isDead) {
        this.emit('message', { id, ok: { image: photo, method: 'plain' } });
      }
    }, 5);
  }
}

vi.mock('node:child_process', () => ({
  fork: (_file: string, _args: string[], { env }: { env: Record<string, string> }) => {
    const helper = new FakeHelper(env.DRESSER_CUTOUT === 'plain');
    started.push(helper);
    return helper;
  },
}));

afterEach(stopCutout);

it('two photos at once both get their cut-out when the model keeps running out of memory', async () => {
  const photos = [Buffer.from('one'), Buffer.from('two')];

  const made = await Promise.all(photos.map(photo => createCutout(photo)));

  expect(made.map(({ image }) => image.toString())).toEqual(['one', 'two']);
  expect(started.map(({ isPlain }) => isPlain)).toEqual([false, false, true]);
}, 5000);
