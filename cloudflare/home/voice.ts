import { type ChildProcess, fork } from 'node:child_process';
import { createServer, type IncomingMessage } from 'node:http';
import { join } from 'node:path';
import { pack, unpack } from '../wire.ts';

const PROGRAM = join(
  import.meta.dirname,
  '../../server/features/assistant/reading-voice/helper-process.ts',
);

let program: ChildProcess | undefined;
let line: Promise<unknown> = Promise.resolve();

function askProgram(question: object) {
  const answer = line.then(
    () =>
      new Promise((resolve, reject) => {
        program ??= fork(PROGRAM, { serialization: 'advanced' });
        const asked = program;

        const end = () => {
          asked.off('message', take).off('exit', fail);
        };

        const take = (reply: unknown) => {
          end();
          resolve(reply);
        };

        const fail = () => {
          end();
          program = undefined;
          reject(new Error('The voice stopped'));
        };

        asked.on('message', take).on('exit', fail);
        asked.send(question);
      }),
  );

  line = answer.catch(() => {});
  return answer;
}

async function read(request: IncomingMessage) {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  return unpack(Buffer.concat(chunks));
}

const server = createServer(async (request, response) => {
  const key = process.env.HELPER_KEY;

  if (!key || request.headers.authorization !== `Bearer ${key}` || request.url !== '/voice') {
    response.writeHead(401).end();
    return;
  }

  const reply = await askProgram(await read(request)).then(
    value => ({ value }),
    error => ({ failed: String(error?.message ?? error) }),
  );

  response.end(pack(reply));
});

server.listen(Number(process.env.PORT ?? 8790));
