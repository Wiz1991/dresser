import { createServer, type IncomingMessage } from 'node:http';
import type { Ask, Reply } from '@komoda/server/features/assistant/reading-voice/helper-process.ts';
import { loadReadingVoice } from '@komoda/server/features/assistant/reading-voice/model.ts';
import { pack, unpack } from '@komoda/server/worker/bindings/wire.ts';

const say = await loadReadingVoice();
let line: Promise<unknown> = Promise.resolve();

async function read(request: IncomingMessage) {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  return unpack(Buffer.concat(chunks)) as Ask;
}

function speak({ text, language }: Ask): Promise<Reply> {
  const reply = line
    .then(() => say(text, language))
    .then(
      sound => ({ sound }),
      error => ({ error: String(error).slice(0, 200) }),
    );

  line = reply;
  return reply;
}

createServer(async (request, response) => {
  try {
    response.end(request.method === 'POST' ? pack(await speak(await read(request))) : 'ready');
  } catch {
    response.destroy();
  }
}).listen(Number(process.env.PORT ?? 8080));

process.on('SIGTERM', () => process.exit(0));
