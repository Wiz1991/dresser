import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export const run = promisify(execFile);

export const IMAGE = process.env.DRESSER_IMAGE ?? 'dresser:dev';
export const LABEL = 'app.dresser.e2e';
export const NAME_PREFIX = 'dresser-e2e-';

const MAX_OUTPUT = 64e6;

export async function docker(...args: string[]) {
  const { stdout } = await run('docker', args, { maxBuffer: MAX_OUTPUT });
  return stdout.trim();
}

const listIds = async (...args: string[]) => (await docker(...args)).split('\n').filter(Boolean);

export async function removeLeftovers() {
  const containers = await listIds('ps', '-aq', '--filter', `label=${LABEL}`);
  if (containers.length) {
    await docker('rm', '-f', ...containers);
  }

  const volumes = await listIds('volume', 'ls', '-q', '--filter', `name=${NAME_PREFIX}`);
  if (volumes.length) {
    await docker('volume', 'rm', '-f', ...volumes).catch(() => '');
  }
}
