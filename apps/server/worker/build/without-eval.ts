import { readFileSync } from 'node:fs';

const PARAMS = "return new Function('NullObject', fnBody.join('\\n'))(NullObject)";
const PARAMS_PLAIN =
  'return (...values) => { const made = new NullObject(); params.forEach((name, i) => { made[name] = i < 4 ? values[i] : values[4][i - 4]; }); return made; }';

const CONSTRAINTS = "new Function('derivedConstraints', lines.join('\\n'))";
const CONSTRAINTS_PLAIN = '() => this.handlers.at(-1)';

const PREFIX = "return new Function('path', 'i', `'use strict'\\nreturn ${lines.join(' && ')}`)";
const PREFIX_PLAIN = 'return (path, i) => path.startsWith(prefix, i)';

export function withoutEval(path: string) {
  const text = readFileSync(path, 'utf8');

  const changed = text
    .replace(PARAMS, PARAMS_PLAIN)
    .replace(CONSTRAINTS, CONSTRAINTS_PLAIN)
    .replace(PREFIX, PREFIX_PLAIN);

  if (changed === text) {
    throw new Error(`find-my-way has changed: ${path}`);
  }

  return changed;
}
