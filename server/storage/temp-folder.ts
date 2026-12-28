import { mkdirSync } from 'node:fs';
import { mkdtemp, readdir, rm, stat, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PREFIX = 'dresser-tmp-';

export async function getTempFolder<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), `${PREFIX}${process.pid}-`));

  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function getFreeSpace() {
  const { bavail, bsize } = await statfs(tmpdir());
  return bavail * bsize;
}

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException)?.code === 'EPERM';
  }
};

const getMaker = (name: string) =>
  name.startsWith(PREFIX) ? +name.slice(PREFIX.length).split('-')[0] || 0 : 0;

async function isLeftBehind(path: string, pid: number, started: number) {
  if (pid !== process.pid) {
    return !isAlive(pid);
  }

  const info = await stat(path).catch(() => null);
  return !!info && info.mtimeMs < started;
}

export async function deleteOldTempFiles() {
  mkdirSync(tmpdir(), { recursive: true, mode: 0o700 });
  const started = Date.now() - process.uptime() * 1000;

  for (const name of await readdir(tmpdir()).catch(() => [])) {
    const pid = getMaker(name);
    const path = join(tmpdir(), name);
    if (pid && (await isLeftBehind(path, pid, started))) {
      await rm(path, { recursive: true, force: true }).catch(() => {});
    }
  }
}
