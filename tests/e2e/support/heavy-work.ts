import { mkdirSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { pause } from './time.ts';

const TURNS = Number(process.env.E2E_HEAVY ?? 2);

export async function waitForTurn() {
  for (;;) {
    for (let turn = 0; turn < TURNS; turn++) {
      const folder = join(process.env.E2E_SLOTS!, String(turn));

      try {
        mkdirSync(folder);
        return () => rmdirSync(folder);
      } catch {}
    }

    await pause(250);
  }
}
