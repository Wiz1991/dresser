import { createInterface } from 'node:readline';

const NAMES_NEEDED: Record<string, number> = {
  ISL: 8,
  ISLS: 8,
  ATOL: 8,
  MTS: 6,
  RGN: 5,
  CST: 5,
  PEN: 6,
  LK: 10,
  PPL: 8,
};

const ISLANDS = ['ISL', 'ISLS', 'ATOL'];
const HIGH_CENTRE = 300;
const NEAR_DEGREES = 0.4;
const SMALLEST_TOWN = 500;
const PEOPLE_FOR_A_NAME = 500;
const MOST_NAMES = 25;

interface Row {
  cells: string[];
  names: string[];
}

const isLatin = (name: string) => /^[\p{Script=Latin}\p{M}\s'’.-]+$/u.test(name);

const simplify = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[^\p{L}]/gu, '')
    .toLowerCase();

const listDifferentNames = (names: string) => [
  ...new Map(
    names
      .split(',')
      .filter(isLatin)
      .map(name => [simplify(name), name]),
  ).values(),
];

const towns: string[][] = [];
const places: Row[] = [];

for await (const line of createInterface({ input: process.stdin })) {
  const cells = line.split('\t');
  const [, , , others, , , group, kind] = cells;
  const names = listDifferentNames(others);
  const population = +cells[14];

  if (group === 'P' && population >= SMALLEST_TOWN) {
    towns.push(cells);
    continue;
  }

  const isPeopled = ISLANDS.includes(kind) && population > 0;
  const isEmptyVillage = group === 'P' && !population;

  if (
    kind in NAMES_NEEDED &&
    !isEmptyVillage &&
    (isPeopled || names.length >= NAMES_NEEDED[kind])
  ) {
    places.push({ cells, names });
  }
}

const isNear = (one: string[], other: string[]) =>
  Math.abs(+one[4] - +other[4]) < NEAR_DEGREES && Math.abs(+one[5] - +other[5]) < NEAR_DEGREES;

function findMainTown(cells: string[]) {
  const near = towns.filter(town => town[8] === cells[8] && isNear(town, cells));
  return near.sort((one, other) => +other[14] - +one[14])[0];
}

for (const { cells, names } of places.sort((one, other) => +one.cells[0] - +other.cells[0])) {
  const isHighIsland = ISLANDS.includes(cells[7]) && +cells[16] > HIGH_CENTRE;
  const spot = (isHighIsland && findMainTown(cells)) || cells;
  const population = Math.max(+cells[14], names.length * PEOPLE_FOR_A_NAME);
  const zone = cells[17] || spot[17];

  if (zone) {
    console.log(
      [
        cells[0],
        cells[1],
        names.slice(0, MOST_NAMES).join(','),
        spot[4],
        spot[5],
        cells[8],
        cells[10],
        population,
        spot[16],
        zone,
      ].join('\t'),
    );
  }
}
