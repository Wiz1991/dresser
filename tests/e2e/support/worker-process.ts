import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '../../..');
const WORKERS = join(ROOT, 'tests/e2e/workers');
const WRANGLER = join(ROOT, 'node_modules/.bin/wrangler');
const PATIENCE = 5000;

type Settings = Record<string, string>;

async function findFreePort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
}

export class WorkerProcess {
  folder = mkdtempSync(join(tmpdir(), 'komoda-e2e-'));
  port = 0;
  child?: ChildProcess;

  async start(settings: Settings) {
    this.port ||= await findFreePort();
    const configs = [this.writeConfig('app', settings), this.writeConfig('image-processor')];
    const log = openSync(join(this.folder, 'log'), 'a');

    this.child = spawn(
      WRANGLER,
      [
        'dev',
        ...configs.flatMap(path => ['-c', path]),
        ...['--port', String(this.port), '--ip', '127.0.0.1', '--inspector-port', '0'],
        ...['--persist-to', join(this.folder, 'data')],
        '--show-interactive-dev-session=false',
      ],
      {
        cwd: this.folder,
        detached: true,
        stdio: ['ignore', log, log],
        env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      },
    );

    closeSync(log);
  }

  get isRunning() {
    return !!this.child && this.child.exitCode === null && this.child.signalCode === null;
  }

  async stop(signal: NodeJS.Signals = 'SIGTERM') {
    const { child } = this;

    if (!child || !this.isRunning) {
      return;
    }

    const end = once(child, 'exit');
    this.kill(signal);
    const timer = setTimeout(() => this.kill('SIGKILL'), PATIENCE);
    await end;
    clearTimeout(timer);
    this.kill('SIGKILL');
  }

  readLog() {
    return readFileSync(join(this.folder, 'log'), 'utf8');
  }

  async remove() {
    await this.stop('SIGKILL');
    rmSync(this.folder, { recursive: true, force: true, maxRetries: 5 });
  }

  private kill(signal: NodeJS.Signals) {
    try {
      process.kill(-this.child!.pid!, signal);
    } catch {}
  }

  private writeConfig(name: string, settings: Settings = {}) {
    const config = JSON.parse(readFileSync(join(WORKERS, `${name}.json`), 'utf8'));
    const path = join(this.folder, `${name}.json`);
    config.main = join(WORKERS, config.main);
    config.vars = { ...settings, IMAGES_URL: process.env.E2E_IMAGES_URL };

    if (config.assets) {
      config.assets.directory = join(WORKERS, config.assets.directory);
    }

    writeFileSync(path, JSON.stringify(config));
    return path;
  }
}
