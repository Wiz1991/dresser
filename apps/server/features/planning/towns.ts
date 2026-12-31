import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';
import { gunzipSync } from 'node:zlib';
import { DAY } from '@komoda/domain/time.ts';
import * as yauzl from 'yauzl';
import holidayPlaces from './holiday-places.tsv';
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

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS town (
    id INTEGER PRIMARY KEY, name TEXT, region TEXT, country TEXT, population INTEGER,
    lat REAL, lon REAL, elevation INTEGER, zone TEXT
  );
  CREATE TABLE IF NOT EXISTS town_name (
    name TEXT, town INTEGER, is_own INTEGER, PRIMARY KEY (name, town)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS station (id TEXT PRIMARY KEY, lat REAL, lon REAL, elevation INTEGER);
  CREATE TABLE IF NOT EXISTS towns_read (at INTEGER);
  CREATE INDEX IF NOT EXISTS town_lat ON town (lat);
  CREATE INDEX IF NOT EXISTS station_lat ON station (lat);
`;

const EMPTY =
  'DELETE FROM towns_read; DELETE FROM town; DELETE FROM town_name; DELETE FROM station';

let storage: DurableObjectStorage;
let reading: Promise<void> | undefined;

export async function prepareTowns(opened: DurableObjectStorage) {
  storage = opened;
  reading = undefined;
  storage.sql.exec(SCHEMA);
  await readTownsWhenOld();
}

function readTownsWhenOld(): Promise<void> {
  if (!reading) {
    reading = refreshTowns();

    reading.catch(() => {
      setTimeout(() => {
        reading = undefined;
      }, RETRY_AFTER).unref();
    });
  }

  return reading;
}

async function refreshTowns() {
  const [read] = storage.sql.exec<{ at: number }>('SELECT at FROM towns_read').toArray();

  if (!read) {
    await downloadTowns();
  } else if (read.at < Date.now() - KEPT_FOR) {
    await downloadTowns().catch(() => {});
  }
}

async function downloadTowns() {
  const geonames = getBase('GEONAMES_BASE_URL', 'https://download.geonames.org');
  const meteostat = getBase('METEOSTAT_STATIONS_URL', 'https://bulk.meteostat.net');

  const [cities, regions, stations] = await Promise.all([
    download(`${geonames}/export/dump/cities500.zip`),
    download(`${geonames}/export/dump/admin1CodesASCII.txt`),
    download(`${meteostat}/v2/stations/lite.json.gz`),
  ]);

  storage.sql.exec(EMPTY);
  await addTowns(cities, readRegions(regions.toString()));
  addStations(stations);
  storage.sql.exec('INSERT INTO towns_read VALUES (?)', Date.now());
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

const ADD_TOWN = 'INSERT OR IGNORE INTO town VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)';
const ADD_NAME = 'INSERT OR IGNORE INTO town_name VALUES (?, ?, ?)';
const ADD_STATION = 'INSERT OR IGNORE INTO station VALUES (?, ?, ?, ?)';

async function addTowns(zipped: Buffer, regions: Map<string, string>) {
  const { sql } = storage;

  const add = ([
    id,
    name,
    others,
    lat,
    lon,
    country,
    area,
    population,
    elevation,
    zone,
  ]: string[]) => {
    const region = regions.get(`${country}.${area}`) ?? null;
    const height = Math.max(+elevation, LOWEST_TOWN);
    sql.exec(ADD_TOWN, +id, name, region, country, +population, +lat, +lon, height, zone);
    const names = [name, ...(+population >= MAJOR_TOWN ? others.split(',') : [])];

    for (const simple of new Set(names.map(simplifyName))) {
      if (simple) {
        sql.exec(ADD_NAME, simple, +id, +(simple === simplifyName(name)));
      }
    }
  };

  const addAll = (rows: string[][]) => storage.transactionSync(() => rows.forEach(add));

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

  for (const line of holidayPlaces.trimEnd().split('\n')) {
    yield line.split('\t');
  }
}

interface ListedStation {
  id: string;
  location: { latitude: number; longitude: number; elevation: number | null };
}

function addStations(zipped: Buffer) {
  const list = JSON.parse(gunzipSync(zipped).toString()) as ListedStation[];

  storage.transactionSync(() => {
    for (const { id, location } of list) {
      const { latitude, longitude, elevation } = location;
      storage.sql.exec(ADD_STATION, id, latitude, longitude, elevation ?? 0);
    }
  });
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

type FoundTown = Spot & {
  name: string;
  region: string | null;
  country: string;
};

export async function searchTowns(query: string): Promise<Place[]> {
  const name = simplifyName(query);
  if (name.length < 2) {
    return [];
  }

  await readTownsWhenOld();

  const found = storage.sql
    .exec<FoundTown>(
      `
      SELECT town.*, MAX(
        CASE
          WHEN town_name.name <> ?1 THEN 1
          WHEN is_own THEN ${OWN_NAME_WEIGHT}
          ELSE ${OTHER_NAME_WEIGHT}
        END
      ) AS weight
      FROM town_name JOIN town ON town.id = town_name.town
      WHERE town_name.name >= ?1 AND town_name.name < ?2
      GROUP BY town.id
      ORDER BY (population + 1) * weight DESC
      LIMIT 8
    `,
      name,
      `${name}\u{10ffff}`,
    )
    .toArray();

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
  await readTownsWhenOld();
  const query = `SELECT * FROM ${table} WHERE lat BETWEEN ? AND ?`;

  const rows = storage.sql
    .exec(query, spot.lat - degrees, spot.lat + degrees)
    .toArray() as unknown as T[];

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
