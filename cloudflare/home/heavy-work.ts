import { type ChildProcess, fork } from 'node:child_process';
import { createServer } from 'node:http';
import { join } from 'node:path';
import sharp from 'sharp';
import { pack, unpack } from '../wire.ts';

const SERVER = join(import.meta.dirname, '../../server');
const PROGRAMS: Record<string, [string, string[]]> = {
  cutout: [join(SERVER, 'features/capture/cutout/helper-process.ts'), []],
  voice: [join(SERVER, 'features/assistant/reading-voice/helper-process.ts'), []],
  reader: [join(SERVER, 'jobs/child-process.ts'), ['dresser:apart']],
};

const running: Record<string, ChildProcess> = {};
const lines: Record<string, Promise<unknown>> = {};

function askProgram(name: string, question: unknown) {
  const answer = (lines[name] ?? Promise.resolve()).then(
    () =>
      new Promise((resolve, reject) => {
        running[name] ??= fork(...PROGRAMS[name], { serialization: 'advanced' });
        const program = running[name];

        const end = () => {
          program.off('message', take).off('exit', fail);
        };

        const take = (reply: unknown) => {
          end();
          resolve(reply);
        };

        const fail = () => {
          end();
          delete running[name];
          reject(new Error(`${name} stopped`));
        };

        program.on('message', take).on('exit', fail);
        program.send(question as object);
      }),
  );

  lines[name] = answer.catch(() => {});
  return answer;
}

function runSharp({ start, steps, end }: any) {
  let picture: any = sharp(...(start as [any]));

  for (const [name, args] of steps) {
    picture = picture[name](...args);
  }

  return picture[end[0]](...end[1]);
}

const server = createServer(async (request, response) => {
  if (request.headers.authorization !== `Bearer ${process.env.HELPER_KEY}`) {
    response.writeHead(401).end();
    return;
  }

  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  const what = request.url!.slice(1);
  const question = unpack(Buffer.concat(chunks));

  const reply = await Promise.resolve()
    .then(() => (what === 'sharp' ? runSharp(question) : askProgram(what, question)))
    .then(
      value => ({ value }),
      error => ({ failed: String(error?.message ?? error) }),
    );

  response.end(pack(reply));
});

server.listen(Number(process.env.PORT ?? 8790));
