import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { LookPiece, Occasion, SavedLook } from '@komoda/domain/types.ts';
import { drawGarmentArt } from '@komoda/web/src/lib/art/draw.ts';
import sharp from 'sharp';
import { unlessCutOff } from './unless-cut-off.ts';

export interface FakePin extends SavedLook {
  ground?: string;
}

const piece = (
  type: LookPiece['type'],
  colour: string,
  hex: string,
  more: Partial<LookPiece> = {},
): LookPiece => ({ type, colour, hex, pattern: 'plain', ...more });

let count = 0;

export const aPin = (
  about: string,
  pieces: LookPiece[],
  more: { style?: Occasion; ground?: string } = {},
): FakePin => ({
  id: `9147936802${String(++count).padStart(8, '0')}`,
  style: 'casual',
  about,
  pieces,
  ...more,
});

const WIDE = { cut: 'wide' } as const;

export const somePins = (): FakePin[] => [
  aPin(
    'Olive overshirt over a white T-shirt with loose jeans',
    [
      piece('overshirt', 'Olive', '#5b6247', WIDE),
      piece('tee', 'White', '#f1f0ec'),
      piece('jeans', 'Mid blue', '#5a7596', WIDE),
      piece('sneaker', 'White', '#ececea'),
    ],
    { ground: '#dcd6cc' },
  ),
  aPin('', [], { ground: '#7fa3a0' }),
  aPin(
    'Camel coat, cream jumper and grey trousers',
    [
      piece('coat', 'Camel', '#b58a5a'),
      piece('knit', 'Cream', '#e6dcc6'),
      piece('trousers', 'Grey', '#7f838a', WIDE),
      piece('loafer', 'Dark brown', '#3f2a20'),
    ],
    { style: 'smartcasual', ground: '#e8e5df' },
  ),
  aPin(
    'Navy jumper with ecru jeans and a burgundy cap',
    [
      piece('knit', 'Navy', '#26304f'),
      piece('jeans', 'Ecru', '#e4dcc8', WIDE),
      piece('sneaker', 'Grey', '#9a9c9f'),
      piece('cap', 'Burgundy', '#6d2430'),
    ],
    { ground: '#c9d2d6' },
  ),
  aPin(
    'Brown jacket, striped T-shirt and dark jeans',
    [
      piece('jacket', 'Brown', '#5b4030'),
      piece('tee', 'White', '#eeece4', { pattern: 'stripe' }),
      piece('jeans', 'Dark blue', '#27324a', WIDE),
      piece('boot', 'Dark brown', '#3b271d'),
    ],
    { ground: '#d8cfc0' },
  ),
];

async function draw({ pieces, ground = '#e5e2dc' }: FakePin): Promise<Buffer> {
  const places: Record<string, [left: number, top: number, width: number]> = {
    coat: [20, 40, 290],
    jacket: [20, 40, 290],
    overshirt: [20, 50, 290],
    knit: [270, 30, 260],
    tee: [280, 60, 230],
    jeans: [240, 320, 280],
    trousers: [240, 320, 280],
    chinos: [240, 320, 280],
    cap: [60, 340, 150],
    boot: [40, 520, 170],
    loafer: [40, 520, 170],
    sneaker: [40, 520, 170],
  };

  const layers = await Promise.all(
    pieces.map(async ({ type, hex, pattern, cut }) => {
      const [left, top, width] = places[type] ?? [150, 200, 250];

      const drawing = drawGarmentArt({
        type,
        color: hex,
        tex: pattern === 'plain' ? undefined : pattern,
        cut,
      });

      const svg = decodeURIComponent(drawing.slice(drawing.indexOf(',') + 1));
      return { left, top, input: await sharp(Buffer.from(svg)).resize({ width }).png().toBuffer() };
    }),
  );

  return sharp({ create: { width: 564, height: 800, channels: 3, background: ground } })
    .composite(layers)
    .jpeg({ quality: 88 })
    .toBuffer();
}

const drawings = new Map<string, Promise<Buffer>>();

function drawOnce(pin: FakePin) {
  const key = JSON.stringify([pin.pieces, pin.ground]);
  const drawing = drawings.get(key) ?? draw(pin);
  drawings.set(key, drawing);
  return drawing;
}

export type FakePinterest = Awaited<ReturnType<typeof startFakePinterest>>;

export async function startFakePinterest() {
  const board = {
    name: 'Looks',
    pins: somePins(),
    page: 50,
    status: 200,
  };

  const asked: string[] = [];
  const fetched = new Set<string>();
  const seen = new Set<string>();
  let url = '';

  const boardAnswer = (origin: string) => ({
    status: 'success',
    data: {
      board: { name: board.name, pin_count: board.pins.length },
      pins: board.pins
        .toReversed()
        .slice(0, board.page)
        .map(({ id }) => ({
          id,
          description: '',
          images: { '564x': { url: `${origin}/564x/${id}.jpg`, width: 564, height: 800 } },
        })),
    },
  });

  const server = http.createServer(
    unlessCutOff(async (request, response) => {
      const path = request.url!.split('?')[0];
      const origin = `http://${request.headers.host}`;
      asked.push(path);

      const send = (status: number, type: string, body: string | Buffer) =>
        response.writeHead(status, { 'content-type': type }).end(body);
      const pin = board.pins.find(({ id }) => path === `/564x/${id}.jpg`);

      if (pin) {
        fetched.add(pin.id);
        send(200, 'image/jpeg', await drawOnce(pin));
      } else if (path === '/v3/pidgets/boards/someone/looks/pins/') {
        const body = board.status === 200 ? boardAnswer(origin) : { status: 'failure' };
        send(board.status, 'application/json', JSON.stringify(body));
      } else if (path === '/pin.it/looks') {
        response.writeHead(302, { location: `${origin}/someone/looks/?invite_code=abc` }).end();
      } else if (path === '/someone/looks/') {
        send(200, 'text/html', '<title>Looks</title>');
      } else {
        send(404, 'application/json', '{"status":"failure","message":"Board not found."}');
      }
    }),
  );

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    url,
    env: { PINTEREST_BASE_URL: url, DRESSER_ALLOW_PRIVATE_FETCH: '1' },
    board,
    asked,
    see: ({ text }: { text: string }) => {
      const count = +(/\d+/.exec(text)?.[0] ?? 0);
      const ids = [...fetched]
        .sort((one, other) => +seen.has(one) - +seen.has(other))
        .slice(0, count);
      const shown = board.pins.toReversed().filter(({ id }) => ids.includes(id));
      ids.forEach(id => seen.add(id));
      fetched.clear();

      return {
        looks: shown.map(({ style, about, pieces }, index) => ({
          n: index + 1,
          style,
          about,
          pieces: pieces.map(one => ({ ...one, cut: one.cut ?? null })),
        })),
      };
    },
    close: () =>
      new Promise<void>(resolve => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
