import { TYPES } from '@komoda/domain/clothes/kinds.ts';
import type { BodyChart, GarmentFit, GarmentType, Slot } from '@komoda/domain/types.ts';
import { getPageText } from '../product-pages/page-text.ts';
import {
  type Field,
  getMeasureField,
  getUnit,
  isMeasureLabel,
  isRange,
  parseCentimetres,
  parseNumbers,
  parseRange,
  toBodyChart,
  toDresserMeasure,
  type Unit,
} from './chart-measures.ts';
import { type Department, getChartPart, isForDepartment, scoreSection } from './chart-sections.ts';
import { getSizeMatch, isSize } from './chart-sizes.ts';
import { parseTables, type Table } from './chart-tables.ts';

export interface Chart {
  fit: GarmentFit;
  body?: BodyChart;
  note: string;
  kind: 'garment' | 'body' | 'none';
}

type Cell = [label: string, value: string];

const BODY_WORDS =
  /body (?:measurements?|size)|your (?:body|chest|waist|size|measurements)|to fit (?:chest|waist|bust|hips?)|find your size|how to measure yourself|körpermaße|deine maße|mensurations|mesures? (?:du|de votre) corps|medidas (?:del cuerpo|corporales)|misure (?:del )?corpo|wymiary ciała|model (?:is|wears)/i;

const GARMENT_WORDS =
  /garment (?:measurements?|dimensions?)|(?:product|item|clothing|finished) (?:measurements?|dimensions?)|(?:laid|lying|measured) flat|measured across|pit to pit|body width|body length|half chest|produktmaße|artikelmaße|flach gemessen|mesures? (?:du (?:produit|vêtement)|à plat)|medidas (?:del producto|de la prenda)|misure (?:del )?(?:prodotto|capo)|wymiary (?:produktu|ubrania)|na płasko|leg opening|front rise/i;

const BODY_CHART: Chart = {
  fit: {},
  kind: 'body',
  note: 'This chart says which body each size is for, not the measurements of the item, so it wasn’t used. Look for "garment" or "product measurements", or measure the item lying flat.',
};

const createNoChartAnswer = (note: string): Chart => ({ fit: {}, kind: 'none', note });
const createNoSizeAnswer = (size: string) => createNoChartAnswer(`The chart has no size ${size}.`);

export const getShopNote = (size: string, unit: Unit) =>
  `The shop’s own measurements of size ${size}${unit === 'in' ? ', turned from inches into centimetres' : ''}.`;

const UPPER_BODY: Field[] = ['chest', 'shoulder', 'length', 'sleeve', 'hem'];

const FIELDS_BY_SLOT: Partial<Record<Slot, Field[]>> = {
  base: UPPER_BODY,
  top: UPPER_BODY,
  mid: UPPER_BODY,
  outer: UPPER_BODY,
  bottom: ['waist', 'hip', 'rise', 'inseam', 'hem', 'length'],
  full: ['chest', 'shoulder', 'length', 'sleeve', 'waist', 'hip', 'inseam', 'rise', 'hem'],
};

const TROUSERS: GarmentType[] = ['jeans', 'chinos', 'trousers', 'sweats', 'leggings', 'shorts'];

export function getFieldsFor(type: GarmentType) {
  const fields = new Set<Field>(FIELDS_BY_SLOT[TYPES[type].slot] ?? []);

  if (TROUSERS.includes(type)) {
    fields.delete('length');
  }

  return fields;
}

const BODY_FIELDS_BY_PART: Record<string, (keyof BodyChart)[]> = {
  upper: ['chest'],
  bottom: ['waist', 'hip'],
  full: ['chest', 'waist', 'hip'],
};

export function createBodyAnswer(
  ranges: Parameters<typeof toBodyChart>[0],
  unit: Unit | null,
  type: GarmentType,
): Chart {
  const fields: Field[] = BODY_FIELDS_BY_PART[getChartPart(type)] ?? [];

  const body = toBodyChart(
    ranges.filter(({ field }) => fields.includes(field)),
    unit,
  );

  return Object.keys(body).length ? { ...BODY_CHART, body } : BODY_CHART;
}

interface Wanted {
  type: GarmentType;
  size: string;
  allowed: Set<Field>;
}

function readTable(table: Table, wanted: Wanted): Chart | null {
  const { size } = wanted;
  const width = Math.max(...table.rows.map(row => row.length));
  const rows = table.rows.map(row => (row.length === width - 1 ? ['', ...row] : row));
  const cells = getCellsOfSize(rows, size);
  if (!cells || cells === 'no such size') {
    return cells && createNoSizeAnswer(size);
  }

  const measured = cells.filter(
    ([label, value]) => getMeasureField(label) && parseNumbers(value).length,
  );
  if (!measured.length) {
    return null;
  }

  const labels = cells.map(([label]) => label).join(' ');
  return judge(measured, `${table.around} ${labels} ${rows[0].join(' ')}`, wanted);
}

function getCellsOfSize(rows: string[][], size: string): Cell[] | 'no such size' | null {
  const sizesAt = rows.findIndex(row => row.slice(1).filter(isSize).length > 1);
  const hasFieldsDown = rows.some((row, i) => i !== sizesAt && getMeasureField(row[0]));
  if (sizesAt >= 0 && hasFieldsDown) {
    return getCellsInColumn(rows, sizesAt, size);
  }

  const fieldsAt = rows.findIndex(row =>
    row.slice(1).some(cell => getMeasureField(cell) || /neck|thigh|height/i.test(cell)),
  );

  return fieldsAt >= 0 ? getCellsInRow(rows, fieldsAt, size) : null;
}

const isRowOfSizes = (row: string[]) =>
  !!row[0] && !isMeasureLabel(row[0]) && row.slice(1).filter(isSize).length > 1;

function getCellsInColumn(
  rows: string[][],
  sizesAt: number,
  size: string,
): Cell[] | 'no such size' {
  const [best] = rows
    .filter((row, i) => i === sizesAt || isRowOfSizes(row))
    .flatMap(row =>
      row.map((cell, column) => ({ column, match: column ? getSizeMatch(cell, size) : 0 })),
    )
    .sort((a, b) => b.match - a.match);
  if (!best.match) {
    return 'no such size';
  }

  return rows.filter((_, i) => i !== sizesAt).map(row => [row[0], row[best.column] ?? '']);
}

function getCellsInRow(rows: string[][], fieldsAt: number, size: string) {
  const head = rows[fieldsAt];
  const body = rows.slice(fieldsAt + 1);

  const getMatch = (row: string[]) => {
    const secondIsSize = row.length > 2 && isSize(row[1] ?? '') && !getMeasureField(head[1] ?? '');
    return Math.max(getSizeMatch(row[0], size), secondIsSize ? getSizeMatch(row[1], size) : 0);
  };

  const best = body
    .map(row => ({ row, match: getMatch(row) }))
    .sort((a, b) => b.match - a.match)[0];
  if (!best?.match) {
    return body.some(row => isSize(row[0])) ? 'no such size' : null;
  }

  return head.map((label, i): Cell => [label, best.row[i] ?? '']).slice(1);
}

function judge(cells: Cell[], around: string, { type, size, allowed }: Wanted): Chart {
  const isAboutRanges = cells.every(([, value]) => isRange(value));

  if (isAboutRanges || (!GARMENT_WORDS.test(around) && looksLikeBody(cells, around))) {
    return readBodySizes(cells, around, type);
  }

  const unit = getUnit(cells.flat().join(' ')) ?? getUnit(around) ?? guessUnit(cells);
  const fit = fitFrom(cells, allowed, unit);

  return Object.keys(fit).length
    ? { fit, kind: 'garment', note: getShopNote(size, unit) }
    : createNoChartAnswer('This chart has no measurements for this kind of clothing.');
}

function readBodySizes(cells: Cell[], around: string, type: GarmentType) {
  const ranges = cells.flatMap(([label, value]) => {
    const range = parseRange(value);
    return range ? [{ field: getMeasureField(label)!, range }] : [];
  });

  const isInCentimetres = cells.some(([, value]) => /cm/i.test(value));
  const unit = isInCentimetres ? 'cm' : getUnit(cells.flat().join(' '));
  return createBodyAnswer(ranges, unit ?? getUnitOfTable(around), type);
}

const getUnitOfTable = (around: string) => {
  const mentionsInches = /\b(?:in|inch(?:es)?|cale)\b/i.test(around);
  return mentionsInches ? null : getUnit(around);
};

function looksLikeBody(cells: Cell[], around: string) {
  if (BODY_WORDS.test(around) || cells.some(([, value]) => isRange(value))) {
    return true;
  }

  const fields = cells.map(([label]) => getMeasureField(label)!);
  const girths = fields.filter(field => ['chest', 'waist', 'hip'].includes(field));
  const hasOnlyBodyFields = fields.every(field =>
    ['chest', 'waist', 'hip', 'inseam', 'sleeve'].includes(field),
  );

  return hasOnlyBodyFields && girths.length > 1;
}

const LEAST_CENTIMETRES: Partial<Record<Field, number>> = {
  chest: 32,
  length: 38,
  shoulder: 25,
  waist: 45,
  hip: 45,
  inseam: 38,
};

function guessUnit(cells: Cell[]): Unit {
  const tooSmall = cells.filter(([label, cell]) => {
    const least = LEAST_CENTIMETRES[getMeasureField(label)!];
    const value = parseCentimetres(cell);
    return least !== undefined && value > 0 && value < least;
  });

  return tooSmall.length > cells.length / 2 ? 'in' : 'cm';
}

function fitFrom(cells: Cell[], allowed: Set<Field>, chartUnit: Unit): GarmentFit {
  const fit: GarmentFit = {};
  const hasFrontRise = cells.some(([label]) => /front/i.test(label));
  const isShoulder = (label: string) => +/shoulder/i.test(label);

  for (const [label, cell] of [...cells].sort((a, b) => isShoulder(b[0]) - isShoulder(a[0]))) {
    const field = getMeasureField(label)!;
    const isBackLength = field === 'length' && /back|rücken|dos/i.test(label);
    const isKnown = fit[field] !== undefined && !isBackLength;
    const isBackRise = field === 'rise' && /back/i.test(label) && hasFrontRise;
    if (!allowed.has(field) || isKnown || isBackRise) {
      continue;
    }

    const unit = /cm/i.test(cell) ? 'cm' : (getUnit(cell) ?? getUnit(label) ?? chartUnit);
    const measure = toDresserMeasure(field, label, parseCentimetres(cell), unit, fit);
    if (measure !== null) {
      fit[field] = measure;
    }
  }

  return fit;
}

export function readChart(
  source: string,
  type: GarmentType,
  size: string,
  isHtml = false,
  department: Department = 'any',
): Chart {
  const allowed = getFieldsFor(type);

  if (!allowed.size) {
    return createNoChartAnswer(
      'Measurements are only used for clothes, not for shoes and accessories.',
    );
  }

  const wanted = { type, size, allowed };
  const text = isHtml ? getPageText(source) : source;
  const inPage = parseTables(source, isHtml);
  const isMeasured = inPage.some(({ rows }) => rows.flat().some(cell => getMeasureField(cell)));
  const tables = isHtml && !isMeasured ? parseTables(text, false) : inPage;

  const charts = tables
    .map(table => ({ table, score: scoreSection(table.sections, type) }))
    .filter(({ table, score }) => score >= 0 && isForDepartment(table.sections, department))
    .sort((a, b) => b.score - a.score)
    .map(({ table }) => readTable(table, wanted))
    .filter((chart): chart is Chart => !!chart);

  const fieldCount = (chart: Chart) => Object.keys(chart.fit).length;
  const [fullest] = charts
    .filter(chart => chart.kind === 'garment')
    .sort((a, b) => fieldCount(b) - fieldCount(a));
  if (fullest) {
    return fullest;
  }

  const bodyChart = charts.find(chart => chart.body) ?? charts.find(chart => chart.kind === 'body');

  return (
    (!bodyChart && readSentence(text, isHtml, wanted)) ||
    bodyChart ||
    charts[0] ||
    createNoChartAnswer('No size chart found here.')
  );
}

function readSentence(text: string, isHtml: boolean, wanted: Wanted): Chart | null {
  const { size } = wanted;

  const cells = [
    ...text.matchAll(
      /(?<![a-zà-ÿ])((?:[a-zà-ÿ]+[ -]){0,3}[a-zà-ÿ]+)(\s*\([^)\n]{1,40}\))?\s*[:=–-]?\s*(\d{1,3}(?:[.,]\d{1,2})?\s?(?:cm|in(?:ch(?:es)?)?\b|"|”|″))/gi,
    ),
  ]
    .map(([, label, inBrackets, value]): Cell => [label + (inBrackets ?? ''), value])
    .filter(([label]) => getMeasureField(label));

  const fields = new Set(cells.map(([label]) => getMeasureField(label)));
  const isAboutGarment = GARMENT_WORDS.test(text) || (!BODY_WORDS.test(text) && !isHtml);
  if (fields.size < 2 || !isAboutGarment) {
    return null;
  }

  const namedSize = /(?:size|größe|taille|talla)\s*:?\s*((?:XX?S|S|M|L|X{1,3}L|\d{2}))\b/i.exec(
    text,
  )?.[1];
  if (namedSize && !getSizeMatch(namedSize, size)) {
    return createNoChartAnswer(`These measurements are for size ${namedSize}, not ${size}.`);
  }

  const chart = judge(cells, text.slice(0, 3000), wanted);

  if (chart.kind === 'garment' && !namedSize) {
    return {
      ...chart,
      note: `Measurements from the shop. It doesn’t say which size they are for, so check them against ${size}.`,
    };
  }

  return chart;
}
