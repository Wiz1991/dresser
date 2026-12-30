import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import https from 'node:https';

const { FORWARD_TO, FORWARD_FOR, FORWARD_KEY } = process.env;
const OFF = JSON.stringify({ error: { code: 'offline', message: 'Komoda doesn’t answer.' } });

export function forward(request: IncomingMessage, response: ServerResponse) {
  const to = new URL(request.url!.replace(/^\/+/, '/'), FORWARD_TO);
  const { request: ask } = to.protocol === 'https:' ? https : http;

  const headers = {
    ...request.headers,
    host: to.host,
    'x-komoda-key': FORWARD_KEY,
    'x-komoda-address': FORWARD_FOR,
    'x-komoda-visitor': request.headers['cf-connecting-ip'] ?? request.socket.remoteAddress,
  };

  for (const name of Object.keys(headers)) {
    if (/^(cf-|cdn-|x-forwarded-|x-real-ip$|connection$)/.test(name)) {
      delete headers[name as keyof typeof headers];
    }
  }

  const asked = ask(to, { method: request.method, headers }, answer => {
    response.writeHead(answer.statusCode!, answer.headers);
    response.flushHeaders();
    answer.pipe(response);
    answer.on('error', () => response.destroy());
  });

  asked.on('error', () => {
    if (response.headersSent) {
      response.destroy();
    } else {
      response.writeHead(502, { 'content-type': 'application/json' }).end(OFF);
    }
  });

  response.on('close', () => asked.destroy());
  request.pipe(asked);
}
