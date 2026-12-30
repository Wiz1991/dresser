import { createReadStream, existsSync, statSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';
import { gunzipSync } from 'node:zlib';
import Database from 'better-sqlite3';
import * as yauzl from 'yauzl';
import { DAY } from '../../../domain/time.ts';
import { getDataDir } from '../../paths.ts';
import { createWeatherDownError, type Place } from './weather-request.ts';

type Spot = Pick<Place, 'lat' | 'lon'>;

interface Town extends Spot {
  elevation: number;
  zone: string;
}

export interface Station extends Spot {
  id: string;
  elevation: number;
}

const KEPT_FOR = 90 * DAY;
const RETRY_AFTER = 60_000;
const LONGEST_DOWNLOAD = 5 * 60_000;
const MAJOR_TOWN = 1500;
const TOWNS_AT_ONCE = 2000;
const LOWEST_TOWN = -430;
const OWN_NAME_WEIGHT = 5000;
const OTHER_NAME_WEIGHT = 50;
const GEONAMES_COLUMNS = [0, 1, 3, 4, 5, 8, 10, 14, 16, 17];
const HOLIDAY_PLACES = join(import.meta.dirname, 'holiday-places.tsv');

const SCHEMA = `
  CREATE TABLE town (
    id INTEGER PRIMARY KEY, name TEXT, region TEXT, country TEXT, population INTEGER,
    lat REAL, lon REAL, elevation INTEGER, zone TEXT
  );
  CREATE TABLE town_name (
    name TEXT, town INTEGER, is_own INTEGER, PRIMARY KEY (name, town)
  ) WITHOUT ROWID;
  CREATE TABLE station (id TEXT PRIMARY KEY, lat REAL, lon REAL, elevation INTEGER);
`;

let opened: { path: string; towns: Promise<Database.Database> } | undefined;

export function openTowns(): Promise<Database.Database> {
  const path = join(getDataDir(), 'towns.db');

  if (opened?.path !== path) {
    const next = { path, towns: findTowns(path) };
    opened = next;

    next.towns.catch(() => {
      setTimeout(() => {
        if (opened === next) {
          opened = undefined;
        }
      }, RETRY_AFTER).unref();
    });
  }

  return opened!.towns;
}

async function findTowns(path: string): Promise<Database.Database> {
  if (!existsSync(path)) {
    await downloadTowns(path);
  } else if (statSync(path).mtimeMs < Date.now() - KEPT_FOR) {
    await downloadTowns(path).catch(() => {});
  }

  return new Database(path, { readonly: true });
}

async function downloadTowns(path: string) {
  const geonames = getBase('GEONAMES_BASE_URL', 'https://download.geonames.org');
  const meteostat = getBase('METEOSTAT_STATIONS_URL', 'https://bulk.meteostat.net');

  const [cities, regions, stations] = await Promise.all([
    download(`${geonames}/export/dump/cities500.zip`),
    download(`${geonames}/export/dump/admin1CodesASCII.txt`),
    download(`${meteostat}/v2/stations/lite.json.gz`),
  ]);

  const unfinished = `${path}.new`;
  await rm(unfinished, { force: true });
  const database = new Database(unfinished);

  try {
    database.pragma('journal_mode = OFF');
    database.exec(SCHEMA);
    await addTowns(database, cities, readRegions(regions.toString()));
    addStations(database, stations);
    database.exec('CREATE INDEX town_lat ON town (lat); CREATE INDEX station_lat ON station (lat)');
  } finally {
    database.close();
  }

  await rename(unfinished, path);
}

const getBase = (name: string, live: string) => (process.env[name] || live).replace(/\/$/, '');

async function download(url: string): Promise<Buffer> {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(LONGEST_DOWNLOAD),
      headers: { 'user-agent': 'dresser' },
    });

    if (response.ok) {
      return Buffer.from(await response.arrayBuffer());
    }
  } catch {}

  throw createWeatherDownError();
}

const readRegions = (text: string) =>
  new Map(text.split('\n').map(line => line.split('\t').slice(0, 2) as [string, string]));

async function addTowns(database: Database.Database, zipped: Buffer, regions: Map<string, string>) {
  const addTown = database.prepare('INSERT OR IGNORE INTO town VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const addName = database.prepare('INSERT OR IGNORE INTO town_name VALUES (?, ?, ?)');

  const addAll = database.transaction((rows: string[][]) => {
    for (const [id, name, others, lat, lon, country, area, population, elevation, zone] of rows) {
      const region = regions.get(`${country}.${area}`) ?? null;
      const names = [name, ...(+population >= MAJOR_TOWN ? others.split(',') : [])];

      addTown.run(
        +id,
        name,
        region,
        country,
        +population,
        +lat,
        +lon,
        Math.max(+elevation, LOWEST_TOWN),
        zone,
      );

      for (const simple of new Set(names.map(simplifyName))) {
        if (simple) {
          addName.run(simple, +id, +(simple === simplifyName(name)));
        }
      }
    }
  });

  let waiting: string[][] = [];

  for await (const row of readTowns(zipped)) {
    waiting.push(row);

    if (waiting.length === TOWNS_AT_ONCE) {
      addAll(waiting);
      waiting = [];
      await new Promise(resolve => setImmediate(resolve));
    }
  }

  addAll(waiting);
}

async function* readTowns(zipped: Buffer) {
  const zip = await yauzl.fromBufferPromise(zipped, { lazyEntries: true });
  const { value: entry } = await zip.eachEntry()[Symbol.asyncIterator]().next();
  if (!entry) {
    throw createWeatherDownError();
  }

  const towns = (await zip.openReadStreamPromise(entry)) as Readable;

  for await (const line of createInterface({ input: towns })) {
    const cells = line.split('\t');
    yield GEONAMES_COLUMNS.map(column => cells[column]);
  }

  for await (const line of createInterface({ input: createReadStream(HOLIDAY_PLACES) })) {
    yield line.split('\t');
  }
}

interface ListedStation {
  id: string;
  location: { latitude: number; longitude: number; elevation: number | null };
}

function addStations(database: Database.Database, zipped: Buffer) {
  const list = JSON.parse(gunzipSync(zipped).toString()) as ListedStation[];
  const addStation = database.prepare('INSERT OR IGNORE INTO station VALUES (?, ?, ?, ?)');

  database.transaction(() => {
    for (const { id, location } of list) {
      addStation.run(id, location.latitude, location.longitude, location.elevation ?? 0);
    }
  })();
}

const simplifyName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[łđøßæœı]/g, letter => PLAIN_LETTERS[letter])
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const PLAIN_LETTERS: Record<string, string> = {
  ł: 'l',
  đ: 'd',
  ø: 'o',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ı: 'i',
};

const countries = new Intl.DisplayNames('en', { type: 'region' });

interface FoundTown extends Spot {
  name: string;
  region: string | null;
  country: string;
}

export async function searchTowns(query: string): Promise<Place[]> {
  const name = simplifyName(query);
  if (name.length < 2) {
    return [];
  }

  const found = (await openTowns())
    .prepare(`
      SELECT town.*, MAX(
        CASE
          WHEN town_name.name <> :name THEN 1
          WHEN is_own THEN ${OWN_NAME_WEIGHT}
          ELSE ${OTHER_NAME_WEIGHT}
        END
      ) AS weight
      FROM town_name JOIN town ON town.id = town_name.town
      WHERE town_name.name >= :name AND town_name.name < :end
      GROUP BY town.id
      ORDER BY (population + 1) * weight DESC
      LIMIT 8
    `)
    .all({ name, end: `${name}\u{10ffff}` }) as FoundTown[];

  return found.map(({ name, lat, lon, region, country }) => ({
    name,
    lat,
    lon,
    country: countries.of(country) ?? country,
    ...(!!region && region !== name && { region }),
    code: country,
  }));
}

const KM_PER_DEGREE = 111;

export function getDistance(from: Spot, to: Spot) {
  const east = (((to.lon - from.lon + 540) % 360) - 180) * Math.cos((from.lat * Math.PI) / 180);
  return Math.hypot(to.lat - from.lat, east) * KM_PER_DEGREE;
}

async function findNear<T extends Spot>(table: 'town' | 'station', spot: Spot, degrees: number) {
  const rows = (await openTowns())
    .prepare(`SELECT * FROM ${table} WHERE lat BETWEEN ? AND ?`)
    .all(spot.lat - degrees, spot.lat + degrees) as T[];

  return rows
    .map(row => ({ row, distance: getDistance(spot, row) }))
    .filter(({ distance }) => distance <= degrees * KM_PER_DEGREE)
    .sort((one, other) => one.distance - other.distance)
    .map(({ row }) => row);
}

export async function findNearestTown(spot: Spot): Promise<Town | undefined> {
  const [near] = await findNear<Town>('town', spot, 1);
  return near ?? (await findNear<Town>('town', spot, 15))[0];
}

export const findStations = (spot: Spot) => findNear<Station>('station', spot, 1.5);
