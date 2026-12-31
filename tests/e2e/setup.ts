import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { RATES } from './support/fakes.ts';
import { createImagesServer } from './workers/images-server.ts';

async function buildWorkers() {
  if (!process.env.E2E_NO_BUILD) {
    await import('./workers/build.ts');
  }
}

async function startImagesServer() {
  const server = createImagesServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close: () => server.close() };
}

async function startFakes() {
  const script = join(import.meta.dirname, '../fakes/all.ts');
  const modules = join(import.meta.dirname, 'run-worker-modules.ts');

  const fakes = spawn(process.execPath, ['--import', modules, script], {
    stdio: ['pipe', 'pipe', 'inherit'],
  });

  const firstLine = once(createInterface(fakes.stdout), 'line');
  const earlyEnd = once(fakes, 'exit').then(() => {
    throw new Error('The fakes did not start.');
  });
  const [line] = await Promise.race([firstLine, earlyEnd]);

  return {
    addresses: JSON.parse(String(line)) as { env: Record<string, string> },
    close: () => fakes.stdin.end(),
  };
}

async function startBank() {
  const rates = Object.entries(RATES).map(
    ([currency, rate]) => `<Cube currency='${currency}' rate='${rate}'/>`,
  );

  const server = createServer((_request, response) => {
    response.setHeader('content-type', 'text/xml');
    response.end(`<Cube time="2026-12-22">${rates.join('')}</Cube>`);
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const { port } = server.address() as AddressInfo;

  return { url: `http://127.0.0.1:${port}`, close: () => server.close() };
}

export default async function setup() {
  await buildWorkers();

  const turns = mkdtempSync(join(tmpdir(), 'dresser-e2e-'));
  process.env.E2E_SLOTS = turns;

  const fakes = await startFakes();
  const bank = await startBank();
  const images = await startImagesServer();
  process.env.E2E_IMAGES_URL = images.url;
  fakes.addresses.env.RATES_URL = bank.url;
  process.env.E2E_FAKES = JSON.stringify(fakes.addresses);

  return async function tearDown() {
    bank.close();
    images.close();
    fakes.close();
    rmSync(turns, { recursive: true, force: true });
  };
}
