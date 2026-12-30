import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const here = import.meta.dirname;
const root = join(here, '..');

const run = (folder, program, ...args) =>
  execFileSync(program, args, { cwd: folder, stdio: 'inherit' });

const title = execFileSync('git', ['log', '-1', '--format=%s'], { cwd: root }).toString().trim();

if (!/^Komoda \d+\.\d+\.\d+$/.test(title) && !process.argv.includes('now')) {
  console.log(`"${title}" is not a tested version. Nothing goes out.`);
  process.exit(0);
}

console.log(`Bringing out "${title}"`);
run(root, 'npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund');
run(root, 'npx', 'vite', 'build');
run(here, 'node', 'build.mjs');
run(join(here, 'hands'), 'npx', 'cf', 'deploy', '--message', title);
run(join(here, 'voice'), 'npx', 'cf', 'deploy', '--message', title);
run(here, 'npx', 'cf', 'deploy', '--message', title);
run(join(here, 'watch'), 'npx', 'cf', 'deploy', '--message', title);
