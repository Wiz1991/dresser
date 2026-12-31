import { join } from 'node:path';
import { buildWorker } from '@komoda/build-worker/build-worker.ts';

const HERE = import.meta.dirname;
await buildWorker(join(HERE, 'src/worker.ts'), join(HERE, 'out'));
