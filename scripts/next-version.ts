import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const NOTHING_SAID = '### Changed\n\n- Small changes inside. Everything looks and works as before.';

export function nextVersion(version: string, unreleased: string) {
  const [major, minor, patch] = version.split('.').map(Number);

  return /^### Added/m.test(unreleased)
    ? `${major}.${minor + 1}.0`
    : `${major}.${minor}.${patch + 1}`;
}

function section(changelog: string, name: string) {
  const start = changelog.indexOf(`\n## [${name}]`) + 1;
  const next = changelog.indexOf('\n## [', start);
  return { start, end: next < 0 ? changelog.length : next + 1 };
}

export function moveLateLines(changelog: string, released: string, version: string) {
  const { start, end } = section(changelog, version);
  const then = section(released, version);
  if (!start || !then.start) {
    return changelog;
  }

  const known = new Set(released.slice(then.start, then.end).split('\n'));
  const late = new Map<string, string[]>();
  let heading = '';

  const stored = changelog
    .slice(start, end)
    .split('\n')
    .filter(line => {
      if (line.startsWith('### ')) {
        heading = line;
      }
      if (known.has(line) || !line.trim()) {
        return true;
      }
      if (!line.startsWith('### ')) {
        late.set(heading, [...(late.get(heading) ?? []), line]);
      }

      return false;
    });

  if (!late.size) {
    return changelog;
  }

  const open = section(changelog, 'Unreleased');
  let unreleased = changelog.slice(open.start, open.end).trimEnd();

  for (const [under, lines] of late) {
    const at = unreleased.indexOf(`\n${under}\n\n`);
    const text = lines.join('\n');

    unreleased =
      at < 0
        ? `${unreleased}\n\n${under}\n\n${text}`
        : unreleased.replace(`\n${under}\n\n`, () => `\n${under}\n\n${text}\n`);
  }

  const settled = stored.join('\n').replace(/\n{3,}/g, '\n\n');
  return `${changelog.slice(0, open.start)}${unreleased}\n\n${settled}${changelog.slice(end)}`;
}

export function closeChangelog(changelog: string, from: string, day: string) {
  const open = changelog.includes('\n## [Unreleased]\n')
    ? changelog
    : changelog.replace('\n## [', '\n## [Unreleased]\n\n## [');
  const parts = open.match(/^(.*?\n## \[Unreleased\]\n)(.*?)(?=^## \[)(.*)$/ms);
  if (!parts) {
    throw new Error('CHANGELOG.md has no version in it yet');
  }

  const [, head, unreleased, rest] = parts;
  const to = nextVersion(from, unreleased);
  const link = `[${from}]: `;
  const at = rest.indexOf(`\n${link}`) + 1;
  const compare = rest.slice(at + link.length).match(/^\S+\/compare\//)?.[0];
  if (!at || !compare) {
    throw new Error(`CHANGELOG.md has no link for ${from} at the end`);
  }

  const links = `${rest.slice(0, at)}[${to}]: ${compare}v${from}...v${to}\n${rest.slice(at)}`;

  return {
    to,
    changelog: `${head}\n## [${to}] - ${day}\n\n${unreleased.trim() || NOTHING_SAID}\n\n${links}`,
  };
}

const NAMED_IN: [file: string, find: (version: string) => string, times: number][] = [
  ['package.json', value => `"version": "${value}"`, 1],
  ['package-lock.json', value => `"name": "dresser",\n  "version": "${value}"`, 1],
  ['package-lock.json', value => `"name": "dresser",\n      "version": "${value}"`, 1],
  ['compose.yaml', value => `DRESSER_VERSION:-${value}}`, 1],
  ['.env.example', value => `ghcr.io/wiz1991/dresser:${value}`, 1],
  ['docs/DEPLOY.md', value => `ghcr.io/wiz1991/dresser:${value}`, 2],
];

export function giveVersion(root: string, day: string, released?: string) {
  const read = (file: string) => readFileSync(join(root, file), 'utf8');
  const from: string = JSON.parse(read('package.json')).version;

  const { to, changelog } = closeChangelog(
    released ? moveLateLines(read('CHANGELOG.md'), released, from) : read('CHANGELOG.md'),
    from,
    day,
  );

  const files = new Map([['CHANGELOG.md', changelog]]);

  for (const [file, find, times] of NAMED_IN) {
    const parts = (files.get(file) ?? read(file)).split(find(from));
    if (parts.length !== times + 1) {
      throw new Error(`${file} should name version ${from} ${times} times, as "${find(from)}"`);
    }

    files.set(file, parts.join(find(to)));
  }

  for (const [file, text] of files) {
    writeFileSync(join(root, file), text);
  }

  return to;
}

if (import.meta.main) {
  const released = process.argv[2] && readFileSync(process.argv[2], 'utf8');
  const day = new Date().toISOString().slice(0, 10);
  console.log(giveVersion(join(import.meta.dirname, '..'), day, released));
}
