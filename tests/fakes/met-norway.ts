import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { crc32, deflateRawSync, gzipSync } from 'node:zlib';

const HOUR = 36e5;

const TOWNS = [
  [
    2643743,
    'London',
    'Londres,Londra',
    51.50853,
    -0.12574,
    'GB',
    'ENG',
    8961989,
    25,
    'Europe/London',
  ],
  [
    2267057,
    'Lisbon',
    'Lisboa,Lissabon',
    38.72509,
    -9.1498,
    'PT',
    '14',
    517802,
    45,
    'Europe/Lisbon',
  ],
  [5160951, 'Lisbon', '', 40.772, -80.76813, 'US', 'OH', 2727, 294, 'America/New_York'],
  [
    5128581,
    'New York City',
    'York',
    40.71427,
    -74.00597,
    'US',
    'NY',
    8804190,
    57,
    'America/New_York',
  ],
  [2633352, 'York', '', 53.95763, -1.08271, 'GB', 'ENG', 153717, 17, 'Europe/London'],
  [3093133, 'Łódź', 'Lodz', 51.77058, 19.47395, 'PL', '74', 700000, 215, 'Europe/Warsaw'],
];

const STATIONS = [
  { id: 'FARAWAY', location: { latitude: 39.6, longitude: -8.4, elevation: 45 } },
  { id: 'EMPTY', location: { latitude: 38.73, longitude: -9.15, elevation: 45 } },
  { id: 'LISBON', location: { latitude: 38.77, longitude: -9.13, elevation: 145 } },
];

function zip(name: string, text: string) {
  const data = Buffer.from(text);
  const packed = deflateRawSync(data);
  const head = Buffer.alloc(26);
  head.writeUInt16LE(20, 0);
  head.writeUInt16LE(8, 4);
  head.writeUInt32LE(crc32(data), 10);
  head.writeUInt32LE(packed.length, 14);
  head.writeUInt32LE(data.length, 18);
  head.writeUInt16LE(name.length, 22);
  const local = Buffer.concat([Buffer.from('PK\x03\x04'), head, Buffer.from(name), packed]);

  const central = Buffer.concat([
    Buffer.from('PK\x01\x02\x14\x00'),
    head,
    Buffer.alloc(14),
    Buffer.from(name),
  ]);

  const end = Buffer.alloc(18);
  end.writeUInt16LE(1, 4);
  end.writeUInt16LE(1, 6);
  end.writeUInt32LE(central.length, 8);
  end.writeUInt32LE(local.length, 12);
  return Buffer.concat([local, central, Buffer.from('PK\x05\x06'), end]);
}

const listTowns = () =>
  TOWNS.map(([id, name, others, lat, lon, country, area, population, elevation, zone]) =>
    [
      id,
      name,
      name,
      others,
      lat,
      lon,
      'P',
      'PPL',
      country,
      '',
      area,
      '',
      '',
      '',
      population,
      '',
      elevation,
      zone,
      '',
    ].join('\t'),
  ).join('\n');

export async function startFakeMetNorway() {
  const sky = {
    temp: 7,
    rain: 0,
    symbol: 'cloudy',
    chance: undefined as number | undefined,
    down: false,
  };

  const requests: { url: string; headers: http.IncomingHttpHeaders }[] = [];

  const createSteps = () => {
    const start = Math.floor(Date.now() / HOUR) * HOUR;
    const isHourly = (index: number) => index < 48;
    const times = Array.from({ length: 48 + 29 }, (_, index) =>
      isHourly(index) ? index : 48 + (index - 48) * 6,
    );

    return times.map((hour, index) => {
      const period = (hours: number) => ({
        summary: { symbol_code: sky.symbol },
        details: {
          precipitation_amount: sky.rain * hours,
          probability_of_precipitation: sky.chance,
          ...(hours === 6 && {
            air_temperature_max: sky.temp + 4,
            air_temperature_min: sky.temp,
          }),
        },
      });

      return {
        time: new Date(start + hour * HOUR).toISOString(),
        data: {
          instant: {
            details: { air_temperature: sky.temp, relative_humidity: 80, wind_speed: 5 },
          },
          ...(isHourly(index) && { next_1_hours: period(1) }),
          next_6_hours: period(6),
        },
      };
    });
  };

  const createYear = (year: string) => {
    const rows = Array.from({ length: 365 }, (_, day) => {
      const date = new Date(Date.UTC(+year, 0, 1 + day));
      return [year, date.getUTCMonth() + 1, date.getUTCDate(), 15, 10, 20, 70, 2, 10].join();
    });

    return ['year,month,day,temp,tmin,tmax,rhum,prcp,wspd', ...rows].join('\n');
  };

  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url!, 'http://x');
    requests.push({ url: request.url!, headers: request.headers });

    if (pathname.includes('/weatherapi/') && request.headers['user-agent']?.includes('example')) {
      return response.writeHead(403).end();
    }
    if (sky.down) {
      return response.writeHead(503).end();
    }
    if (pathname.endsWith('/cities500.zip')) {
      return response.end(zip('cities500.txt', listTowns()));
    }
    if (pathname.endsWith('/admin1CodesASCII.txt')) {
      return response.end('GB.ENG\tEngland\tEngland\t1\nPT.14\tLisbon\tLisbon\t2');
    }
    if (pathname.endsWith('/lite.json.gz')) {
      return response.end(gzipSync(JSON.stringify(STATIONS)));
    }

    const [, year, station] = /\/daily\/(\d+)\/(\w+)\.csv\.gz$/.exec(pathname) ?? [];

    if (station) {
      return station === 'EMPTY'
        ? response.writeHead(404).end()
        : response.end(gzipSync(createYear(year)));
    }

    response.writeHead(200, {
      'content-type': 'application/json',
      expires: new Date(Date.now() + HOUR / 2).toUTCString(),
      'last-modified': new Date().toUTCString(),
    });

    response.end(JSON.stringify({ properties: { timeseries: createSteps() } }));
  });

  await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    sky,
    requests,
    env: {
      WEATHER: 'met-norway',
      WEATHER_CONTACT: 'someone@home.test',
      MET_NORWAY_BASE_URL: url,
      METEOSTAT_BASE_URL: url,
      METEOSTAT_STATIONS_URL: url,
      GEONAMES_BASE_URL: url,
    },
    close: () =>
      new Promise<void>(closed => {
        server.closeAllConnections();
        server.close(() => closed());
      }),
  };
}
