import { type ChildProcess, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

interface Asked {
  port: number;
  data: string;
  env: Record<string, string>;
}

const ROOT = join(import.meta.dirname, '../..');
const FIRST_PORT_APART = 14000;

const file = process.argv[2];
const { port, env, data }: Asked = JSON.parse(readFileSync(file, 'utf8'));
const { WRANGLER = 'wrangler', INSPECT = '0', PROCESSORS_APART = '0' } = process.env;

const voicePort = port + 10000;
const imagesPort = port + 12000;
const imagesAddress = `http://127.0.0.1:${imagesPort}`;
const portsApart = Array.from(
  { length: Number(PROCESSORS_APART) },
  (_, i) => port + FIRST_PORT_APART + i,
);

const readConfig = (name: string) =>
  JSON.parse(readFileSync(join(import.meta.dirname, name), 'utf8'));

function startNode(script: string, at: number) {
  return spawn(process.execPath, [join(ROOT, script)], {
    stdio: 'inherit',
    env: { ...process.env, PORT: String(at) },
  });
}

function startWorkers(at: number, folder: string, inspector: string, configs: string[]) {
  return spawn(
    WRANGLER,
    [
      'dev',
      ...configs.flatMap(path => ['-c', path]),
      ...['--port', String(at), '--inspector-port', inspector, '--persist-to', folder],
      '--show-interactive-dev-session=false',
    ],
    { stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } },
  );
}

function writeAppConfig() {
  const config = readConfig('app.json');
  const path = join(dirname(file), 'wrangler.json');

  config.main = join(ROOT, 'apps/server/out/worker.js');
  config.assets.directory = join(ROOT, 'apps/web/dist');

  config.vars = {
    DRESSER_SECRET: 'made-up',
    ...env,
    ...(!env.LIVE && { TRY: '1' }),
    IMAGES_URL: imagesAddress,
    VOICE_AT: `http://127.0.0.1:${voicePort}/`,
  };

  if (env.NO_BUCKET) {
    delete config.r2_buckets;
  }

  if (portsApart.length) {
    const { bindings } = config.durable_objects;
    config.vars.IMAGE_PROCESSOR_URLS = portsApart.map(one => `http://127.0.0.1:${one}`).join();

    config.durable_objects.bindings = bindings.filter(
      ({ name }: { name: string }) => name !== 'IMAGE_PROCESSOR',
    );
  }

  writeFileSync(path, JSON.stringify(config));

  return path;
}

function writeProcessorConfig() {
  const config = readConfig('image-processor.json');
  const path = join(dirname(file), 'image-processor.json');

  config.main = join(ROOT, 'apps/image-processor/out/worker.js');
  config.vars = { TRY: '1', IMAGES_URL: imagesAddress };
  writeFileSync(path, JSON.stringify(config));

  return path;
}

mkdirSync(data, { recursive: true });

const app = writeAppConfig();
const imageProcessor = writeProcessorConfig();
const helpers = [
  startNode('apps/voice/speak.ts', voicePort),
  startNode('tests/workers/images-server.ts', imagesPort),
];

const workers: ChildProcess[] = [
  startWorkers(port, data, INSPECT, portsApart.length ? [app] : [app, imageProcessor]),
  ...portsApart.map(one => startWorkers(one, join(data, String(one)), '0', [imageProcessor])),
];

function stop() {
  for (const helper of helpers) {
    helper.kill('SIGKILL');
  }

  for (const worker of workers) {
    worker.kill('SIGTERM');
  }

  workers[0].on('exit', () => process.exit(0));
  setTimeout(() => process.exit(0), 3000);
}

process.on('SIGTERM', stop);
process.on('SIGINT', stop);
