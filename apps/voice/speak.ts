import { createServer } from 'node:http';
import { json } from 'node:stream/consumers';
import { loadVoice } from './voice-model.ts';

interface Sentence {
  text: string;
  language: string;
}

const say = await loadVoice();
let line: Promise<unknown> = Promise.resolve();

function speak({ text, language }: Sentence): Promise<Buffer> {
  const sound = line.then(() => say(text, language));
  line = sound.catch(() => {});
  return sound;
}

createServer(async (request, response) => {
  if (request.method !== 'POST') {
    response.end('ready');
    return;
  }

  try {
    response.end(await speak((await json(request)) as Sentence));
  } catch (error) {
    console.error(String(error).slice(0, 200));
    response.writeHead(500).end();
  }
}).listen(Number(process.env.PORT ?? 8080));

process.on('SIGTERM', () => process.exit(0));
