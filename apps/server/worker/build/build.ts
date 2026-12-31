import { join } from 'node:path';
import { bundle } from './bundle.ts';
import { writeHeaders } from './headers.ts';
import { SERVER, WORKER } from './places.ts';

writeHeaders();
await bundle({ entry: join(WORKER, 'worker.ts'), out: join(SERVER, 'out'), isServer: true });
