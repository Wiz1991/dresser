import { createServer } from 'node:http';
import { forward } from './forward.ts';

createServer(forward).listen(Number(process.env.PORT ?? 8080));
