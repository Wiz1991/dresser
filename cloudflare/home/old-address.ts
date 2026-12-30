import { createServer } from 'node:http';
import { forward } from './forward.ts';
import { answerVoice } from './voice.ts';

createServer((request, response) => {
  if (request.url === '/_home/voice') {
    answerVoice(request, response).catch(() => response.destroy());
  } else {
    forward(request, response);
  }
}).listen(Number(process.env.PORT ?? 8080));
