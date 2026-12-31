import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSync } from 'vite';
import { describe, expect, test } from 'vitest';

const ROOT = join(import.meta.dirname, '../..');
const DIRECTIVE = /@ts-|@vite-ignore|biome-ignore|__PURE__/;
const VAGUE_NAME = /(^|\/)(shared|common|utils?|helpers?)(\/|\.tsx?$)/;
const DATABASE_SCHEMA = 'apps/server/src/database/schema/index.ts';
const TOO_DEEP = /^apps\/(server|web\/src)\/features\/[^/]+\/[^/]+\/[^/]+\//;

interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: any;
}

const paths = execFileSync('git', ['ls-files', '*.ts', '*.tsx'], { cwd: ROOT, encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter(path => existsSync(join(ROOT, path)));

const files = paths.map(path => {
  const code = readFileSync(join(ROOT, path), 'utf8');
  const { program, comments } = parseSync(path, code);

  return { path, code, comments, program: program as unknown as Node };
});

type File = (typeof files)[number];

const getLine = (file: File, position: number) => file.code.slice(0, position).split('\n').length;
const getPlace = (file: File, position: number) => `${file.path}:${getLine(file, position)}`;

function visit(value: unknown, onNode: (node: Node) => void) {
  if (Array.isArray(value)) {
    for (const entry of value) {
      visit(entry, onNode);
    }
  } else if (value && typeof value === 'object') {
    if ('type' in value) {
      onNode(value as Node);
    }

    visit(Object.values(value), onNode);
  }
}

function findNodes(file: File, isWanted: (node: Node) => boolean) {
  const found: Node[] = [];

  visit(file.program, node => {
    if (isWanted(node)) {
      found.push(node);
    }
  });

  return found;
}

const countLines = (file: File, node: Node) =>
  file.code.slice(node.start, node.end).split('\n').length;

function usesVariableOf(declaration: Node, condition: Node) {
  const declared = new Set<string>();
  let isUsed = false;

  visit(
    declaration.declarations.map((declarator: Node) => declarator.id),
    node => {
      if (node.type === 'Identifier') {
        declared.add(node.name);
      }
    },
  );

  visit(condition, node => {
    isUsed ||= node.type === 'Identifier' && declared.has(node.name);
  });

  return isUsed;
}

function needsEmptyLine(file: File, before: Node, after: Node) {
  const linesBefore = countLines(file, before);
  const linesAfter = countLines(file, after);
  const isShortCheck = after.type === 'IfStatement' && linesAfter <= 3;

  if (linesBefore === 1 && linesAfter === 1) {
    return false;
  }
  if (before.type === 'VariableDeclaration' && after.type === 'VariableDeclaration') {
    return linesBefore > 3 || linesAfter > 3;
  }
  if (before.type === 'VariableDeclaration' && isShortCheck) {
    return !usesVariableOf(before, after.test);
  }

  return !(before.type === 'IfStatement' && linesBefore <= 3 && isShortCheck);
}

const isTernary = (node?: Node) => node?.type === 'ConditionalExpression';

describe('the code style in docs/code-style.md', () => {
  test('has no comments', () => {
    const found = files.flatMap(file =>
      file.comments
        .filter(comment => !DIRECTIVE.test(comment.value))
        .map(comment => getPlace(file, comment.start)),
    );

    expect(found).toEqual([]);
  });

  test('has no ternary inside another one', () => {
    const found = files.flatMap(file =>
      findNodes(
        file,
        node => isTernary(node) && [node.test, node.consequent, node.alternate].some(isTernary),
      ).map(node => getPlace(file, node.start)),
    );

    expect(found).toEqual([]);
  });

  test('has an empty line between longer steps', () => {
    const found = files.flatMap(file =>
      findNodes(file, node => node.type === 'BlockStatement').flatMap(({ body }) =>
        (body as Node[])
          .filter((statement, index) => {
            const before = body[index - 1];
            if (!before || !needsEmptyLine(file, before, statement)) {
              return false;
            }

            return !/\n\s*\n/.test(file.code.slice(before.end, statement.start));
          })
          .map(statement => getPlace(file, statement.start)),
      ),
    );

    expect(found).toEqual([]);
  });

  test('has no vague names and no folders that are too deep', () => {
    const found = paths.filter(path => VAGUE_NAME.test(path) || TOO_DEEP.test(path));

    expect(found).toEqual([]);
  });

  test('keeps web tests in __tests__ folders', () => {
    const found = paths.filter(
      path => /^apps\/web\/.*\.test\.tsx?$/.test(path) && !/\/__tests__\/[^/]+$/.test(path),
    );

    expect(found).toEqual([]);
  });

  test('has no files that only pass on what others export', () => {
    const found = files.filter(
      ({ path, program }) =>
        path !== DATABASE_SCHEMA &&
        program.body.length > 0 &&
        program.body.every(
          (statement: Node) =>
            statement.type === 'ExportAllDeclaration' ||
            (statement.type === 'ExportNamedDeclaration' && statement.source),
        ),
    );

    expect(found.map(({ path }) => path)).toEqual([]);
  });
});
