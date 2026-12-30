import { buffer } from 'node:stream/consumers';
import { gunzipSync } from 'node:zlib';
import { withEnv } from './environment.ts';
import { startHttpServer } from './http-server.ts';

export interface SentEvent {
  event: string;
  distinct_id: string;
  properties: Record<string, any>;
  options?: Record<string, unknown>;
}

export async function startPosthog() {
  const events: SentEvent[] = [];
  const requests: { path: string; headers: Record<string, unknown>; body: string }[] = [];

  const server = await startHttpServer(async (request, response) => {
    const sent = await buffer(request);
    const body = (sent[0] === 0x1f && sent[1] === 0x8b ? gunzipSync(sent) : sent).toString();
    requests.push({ path: request.url!, headers: request.headers, body });
    events.push(...readEvents(body));
    response.writeHead(200, { 'content-type': 'application/json' }).end('{"status":1}');
  });

  withEnv({ POSTHOG_KEY: 'phc_test', POSTHOG_HOST: server.url });
  const named = (name: string) => events.filter(({ event }) => event === name);
  return { events, requests, named, url: server.url, close: server.close };
}

function readEvents(body: string): SentEvent[] {
  try {
    const sent = JSON.parse(body);
    return [sent.batch ?? sent].flat().filter((one: SentEvent) => one.event);
  } catch {
    return [];
  }
}
