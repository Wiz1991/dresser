import { load } from 'cheerio';
import { listOf, type PageNode, toText } from '../product-pages/page-values.ts';
import { parseJsonLd } from '../product-pages/structured-data.ts';
import { isSize } from './chart-sizes.ts';

export interface Table {
  rows: string[][];
  around: string;
  sections: string[];
}

export const parseTables = (source: string, isHtml: boolean): Table[] =>
  isHtml ? getTablesInHtml(source) : getTablesInText(source);

type Page = ReturnType<typeof load>;

const onOneLine = (text: string) => text.replace(/\s+/g, ' ');

function getTablesInHtml(html: string): Table[] {
  const $ = load(html);
  type Element = ReturnType<typeof tableElements>[number];
  const tableElements = () => $('table').toArray().slice(0, 30);

  const headings = getHeadings($);

  const getRows = (table: Element) => {
    const rows = $(table)
      .find('tr')
      .toArray()
      .map(row =>
        $(row)
          .find('th,td')
          .toArray()
          .map(cell => ({
            text: onOneLine($(cell).text()).trim(),
            columns: getSpan($(cell).attr('colspan')),
            rows: getSpan($(cell).attr('rowspan')),
          })),
      );

    return spreadCells(rows);
  };

  const wordsAround = (table: Element) => {
    const caption = $(table).find('caption').text();

    const inParents = $(table)
      .parents()
      .slice(0, 3)
      .toArray()
      .map(parent => $(parent).clone().children('table,div:has(table)').remove().end().text())
      .join(' ')
      .slice(0, 700);

    const before = $(table).prevAll().slice(0, 3).text();
    return onOneLine(`${caption} ${inParents} ${before}`);
  };

  const tables = tableElements()
    .map(table => {
      const rows = getRows(table);
      const titles = rows.filter(isTitle).map(([title]) => title);

      return {
        rows: rows.filter(cells => cells.length > 1 && !isTitle(cells)),
        around: `${titles.join(' ')} ${wordsAround(table)}`,
        sections: [
          titles[0] ?? '',
          $(table).find('caption').text(),
          ...getTabNames($, table),
          ...(headings.get(table) ?? []),
          $('title').first().text(),
        ]
          .map(name => onOneLine(name).trim())
          .filter(Boolean),
      };
    })
    .filter(table => table.rows.length > 1);

  return [...getTablesInData($), ...tables];
}

const UNITS: Record<string, string> = { CMT: 'cm', INH: 'in' };

function getTablesInData($: Page): Table[] {
  const sizes = parseJsonLd($)
    .flatMap(node => [node, ...listOf<PageNode>(node.hasVariant)])
    .flatMap(node => listOf<PageNode>(node.size))
    .filter(size => listOf(size?.hasMeasurement).length > 0);

  const measures = new Map<string, string[]>();

  sizes.forEach((size, column) => {
    for (const measure of listOf<PageNode>(size.hasMeasurement)) {
      const name = toText(measure.name);
      const value = toText(measure.value);

      if (name && value) {
        const row = measures.get(name) ?? Array<string>(sizes.length).fill('');
        row[column] ||= `${value} ${UNITS[String(measure.unitCode)] ?? ''}`.trim();
        measures.set(name, row);
      }
    }
  });

  if (!measures.size) {
    return [];
  }

  const names = sizes.map(size => toText(size.name) ?? '');
  const rows = [['Size', ...names], ...[...measures].map(([name, row]) => [name, ...row])];
  return [{ rows, around: 'Product measurements', sections: [] }];
}

const MOST_COLUMNS = 40;

const getSpan = (attribute: string | undefined) =>
  Math.min(MOST_COLUMNS, Math.max(1, Number.parseInt(attribute ?? '1', 10) || 1));

const isTitle = (cells: string[]) => !!cells[0] && cells.every(cell => cell === cells[0]);

interface SpannedCell {
  text: string;
  columns: number;
  rows: number;
}

function spreadCells(rows: SpannedCell[][]): string[][] {
  const grid: string[][] = rows.map(() => []);

  rows.forEach((cells, y) => {
    let x = 0;

    for (const cell of cells) {
      while (grid[y][x] !== undefined) {
        x++;
      }

      const right = Math.min(MOST_COLUMNS, x + cell.columns);
      const bottom = Math.min(rows.length, y + cell.rows);

      for (let row = y; row < bottom; row++) {
        grid[row].push(...Array(Math.max(0, x - grid[row].length)));
        grid[row].splice(x, right - x, ...Array(Math.max(0, right - x)).fill(cell.text));
      }

      x = right;
    }
  });

  return grid.map(cells => Array.from(cells, cell => cell ?? ''));
}

const LONGEST_HEADING = 120;

function getHeadings($: Page) {
  const byTable = new Map<unknown, string[]>();
  let current: { level: number; text: string }[] = [];

  for (const element of $('h1,h2,h3,h4,h5,h6,strong,b,summary,table').toArray()) {
    if (element.tagName === 'table') {
      byTable.set(element, current.map(({ text }) => text).reverse());
      continue;
    }

    const text = onOneLine($(element).text()).trim();
    const isInTable = $(element).closest('table').length > 0;
    if (!text || text.length > LONGEST_HEADING || isInTable) {
      continue;
    }

    const level = /^h\d$/.test(element.tagName) ? Number(element.tagName[1]) : 7;
    current = [...current.filter(heading => heading.level < level), { level, text }];
  }

  return byTable;
}

function getTabNames($: Page, table: Parameters<Page>[0]) {
  const links = $(
    'a[href^="#"],[aria-controls],[data-target^="#"],[data-bs-target^="#"]',
  ).toArray();

  return $(table)
    .parents('[id]')
    .toArray()
    .flatMap(parent => {
      const id = $(parent).attr('id')!.replace(/^#/, '');

      const names = links
        .filter(link =>
          ['href', 'aria-controls', 'data-target', 'data-bs-target'].some(
            attribute => $(link).attr(attribute)?.replace(/^#/, '') === id,
          ),
        )
        .map(link => $(link).text());

      return [...names, id.replace(/[-_]+/g, ' ')];
    });
}

function getTablesInText(text: string): Table[] {
  const found: Table[] = [];
  let rows: string[][] = [];
  let before = '';

  const endTable = () => {
    if (rows.length > 1) {
      found.push({ rows, around: before.slice(-500), sections: [] });
    }

    rows = [];
  };

  for (const line of text.split('\n')) {
    const cells = line
      .trim()
      .split(/\s*\|\s*|\t+|\s{2,}|\s*;\s*/)
      .map(cell => cell.trim())
      .filter(Boolean);

    if (cells.length > 1) {
      rows.push(cells);
      continue;
    }

    const words = /\d/.test(line) ? line.trim().split(/\s+/) : cells;

    if (rows.length && words.length > 2 && words.length >= rows[0].length) {
      rows.push(getLabelAndValues(words, rows[0].length - 1));
      continue;
    }

    endTable();
    before += ' ' + line;
  }

  endTable();
  return found.length ? found : getTableOfWords(text);
}

const getLabelAndValues = (words: string[], count: number) => [
  words.slice(0, -count).join(' '),
  ...words.slice(-count),
];

function getTableOfWords(text: string): Table[] {
  const lines = text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => line.split(/\s+/));

  const headAt = lines.findIndex(words => words.filter(isSize).length > 1);
  if (headAt < 0) {
    return [];
  }

  const sizes = lines[headAt].filter(isSize);

  const body = lines
    .slice(headAt + 1)
    .filter(
      words =>
        words.length > sizes.length && words.slice(-sizes.length).every(word => /\d/.test(word)),
    )
    .map(words => getLabelAndValues(words, sizes.length));
  if (!body.length) {
    return [];
  }

  const around = lines.slice(0, headAt).flat().join(' ').slice(-500);
  return [{ rows: [['', ...sizes], ...body], around, sections: [] }];
}
