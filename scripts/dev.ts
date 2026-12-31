import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');

execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });

const { default: startStandIns } = await import('../tests/e2e/setup.ts');
const { Dresser } = await import('../tests/e2e/support/dresser.ts');

const stopStandIns = await startStandIns();
const komoda = await new Dresser().start();

console.log(`\nOpen ${await komoda.signInLink()}\nThe link works once. Ctrl+C stops everything.`);

process.once('SIGINT', async () => {
  await komoda.remove();
  await stopStandIns();
  process.exit();
});
