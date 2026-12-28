// A washer-dryer that does not exist, for tests. The figures are made up, in the shape manuals print them.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Machine, Programme } from '../../domain/types.ts';
import type { Read } from '../../server/features/laundry/manual-reader/manual-reader.schema.ts';

const p = (name: string, o: Partial<Programme>): Programme => ({
  id: name.toLowerCase().replace(/\W+/g, '-'),
  name,
  use: 'wash',
  fabrics: ['cotton'],
  action: 'normal',
  temps: [0, 20, 30, 40, 60],
  unsure: [],
  by: 'manual',
  page: 14,
  ...o,
});
export const PROGRAMMES: Programme[] = [
  p('Cottons', {
    fabrics: ['cotton', 'towels'],
    temps: [0, 20, 30, 40, 60, 90],
    spin: 1400,
    kg: 8,
    minutes: 155,
  }),
  p('Eco 40-60', { fabrics: ['cotton'], temps: [40], spin: 1400, kg: 8, minutes: 210 }),
  p('Easy Care', {
    fabrics: ['synthetic', 'mixed'],
    action: 'mild',
    temps: [0, 20, 30, 40, 60],
    spin: 1200,
    kg: 4,
    minutes: 110,
  }),
  p('Mixed', {
    fabrics: ['mixed'],
    action: 'normal',
    temps: [20, 30, 40],
    spin: 1400,
    kg: 4,
    minutes: 60,
  }),
  p('Delicates', {
    fabrics: ['delicate', 'silk', 'synthetic'],
    action: 'verymild',
    temps: [0, 20, 30, 40],
    spin: 800,
    kg: 2,
    minutes: 45,
  }),
  p('Wool', {
    fabrics: ['wool', 'hand'],
    action: 'verymild',
    temps: [0, 20, 30, 40],
    spin: 800,
    kg: 2,
    minutes: 40,
    softener: false,
  }),
  p('Dark Wash', {
    fabrics: ['dark'],
    special: 'dark',
    action: 'mild',
    temps: [0, 20, 30, 40],
    spin: 1200,
    kg: 4,
    minutes: 100,
  }),
  p('Outdoor', {
    fabrics: ['outdoor'],
    special: 'outdoor',
    action: 'mild',
    temps: [0, 20, 30, 40],
    spin: 800,
    kg: 2,
    minutes: 70,
    softener: false,
    page: 15,
  }),
  p('Quick 15', {
    fabrics: ['cotton', 'synthetic', 'mixed'],
    temps: [0, 20, 30],
    spin: 1000,
    kg: 2,
    minutes: 15,
    quick: true,
    page: 15,
  }),
  p('Rinse', { use: 'other', fabrics: [], temps: [], spin: 1400, page: 15 }),
  p('Cupboard Dry', {
    use: 'dry',
    fabrics: ['cotton', 'towels'],
    temps: [],
    level: 'cupboard',
    kg: 5,
    minutes: 150,
    page: 16,
  }),
  p('Iron Dry', {
    use: 'dry',
    fabrics: ['cotton', 'shirts'],
    temps: [],
    level: 'iron',
    kg: 5,
    minutes: 100,
    page: 16,
  }),
  p('Low Heat Dry', {
    use: 'dry',
    fabrics: ['synthetic', 'mixed', 'cotton'],
    action: 'mild',
    temps: [],
    level: 'cupboard',
    kg: 2.5,
    minutes: 80,
    page: 16,
  }),
  p('Wash and Dry 60', {
    use: 'washdry',
    fabrics: ['cotton', 'mixed'],
    temps: [30, 40],
    spin: 1400,
    level: 'cupboard',
    kg: 1,
    minutes: 60,
    page: 16,
  }),
];
/** What the server makes of the drying programmes for everybody's settings. */
export const DRIES = PROGRAMMES.filter(programme => programme.use === 'dry');
export const MACHINE: Machine = {
  brand: 'Norda',
  model: 'WX 840',
  kg: 8,
  dryKg: 5,
  spins: [0, 400, 600, 800, 1000, 1200, 1400],
  drawer: { main: 'II', softener: 'III' },
  programmes: PROGRAMMES,
  notes: [],
  state: 'ready',
  at: 0,
  manual: { title: 'Norda WX 840 user manual', pages: 40, at: 0 },
};

/* ---------- its manual, on the maker's site ---------- */
const row = (programme: Programme) =>
  programme.use === 'dry'
    ? `${programme.name}   ${programme.fabrics.join(', ')}   ${programme.action === 'normal' ? 'normal heat' : 'low heat'}   max. ${programme.kg} kg   ${programme.minutes} min`
    : `${programme.name}   ${{ cottons: 'Hard-wearing cotton and linen', wool: 'Wool and hand-washable wool' }[programme.id] ?? programme.fabrics.join(', ')}   ${programme.temps.length ? `${programme.temps[0] ? programme.temps[0] + ' °C' : 'cold'} to ${programme.temps.at(-1)} °C` : '-'}   ${programme.spin} rpm   ${programme.kg ? `max. ${programme.kg} kg` : '-'}   ${programme.minutes ?? '-'} min`;
/** Forty pages: English first, then the same in German, as makers do it. */
export async function manualPdf(o: { model?: string; scan?: boolean } = {}) {
  const { PDFDocument, StandardFonts } = await import('@cantoo/pdf-lib');
  const d = await PDFDocument.create();
  const font = await d.embedFont(StandardFonts.Helvetica);
  const model = o.model ?? 'WX 840';
  const fill = (de: boolean) =>
    de
      ? [
          'Bitte lesen Sie die Anleitung und bewahren Sie sie mit dem Gerät auf. Die Wäsche nicht mit der Hand',
          'aus der Trommel nehmen, wenn die Maschine läuft. Das Gerät ist für den Haushalt und nicht für',
        ]
      : [
          'Please read this manual and keep it with your appliance. Do not reach into the drum with your hand',
          'while the machine is running. The appliance is for use in the home and for laundry of the household',
        ];
  d.setCreationDate(new Date(0));
  d.setModificationDate(new Date(0)); // the same bytes every time, also a second later
  const own: Record<number, string[]> = {
    1: [`Norda washing machine ${model}`, 'Instruction manual'],
    9: [
      'The detergent drawer',
      'Compartment II: detergent for the main wash',
      'Compartment I: detergent for the prewash',
      'Compartment III: fabric softener',
    ],
    10: [
      'Setting the temperature and the spin speed',
      'Temperatures: cold, 20, 30, 40, 60, 90 °C',
      'Spin speed: 0, 400, 600, 800, 1000, 1200, 1400 rpm',
    ],
    11: [
      'Preparing the laundry',
      'Sort the laundry by colour and care label. Turn dark things inside out. Close all zips.',
      'Put bras in a laundry net.',
    ],
    14: [
      'Programme overview',
      'Programme   For   Temperature   Spin   Load   Time',
      ...PROGRAMMES.filter(programme => programme.page === 14).map(row),
    ],
    15: ['Programme overview', ...PROGRAMMES.filter(programme => programme.page === 15).map(row)],
    16: [
      'Drying programmes',
      'The machine dries at most 5 kg. Programme   For   Heat   Load   Time',
      ...PROGRAMMES.filter(programme => programme.page === 16).map(row),
    ],
    18: [
      'Faults and what to do',
      'The detergent drawer leaks: clean the detergent drawer and the compartment.',
    ],
  };
  for (let n = 1; n <= 40; n++) {
    const p = d.addPage([595, 842]);
    const de = n > 20;
    if (!o.scan) {
      [...(own[de ? n - 20 : n] ?? []), ...fill(de), `${n}`].forEach((text, i) =>
        p.drawText(text, { x: 40, y: 790 - i * 20, size: 9, font }),
      );
    }
  }
  return Buffer.from(await d.save());
}
/** What a careful reader finds in it. */
export const READING: Read = {
  kg: 8,
  dryKg: 5,
  temps: [0, 20, 30, 40, 60, 90],
  spins: MACHINE.spins,
  drawerMain: 'II',
  drawerSoftener: 'III',
  notes: [{ text: 'Put bras in a laundry net', page: 11 }],
  programmes: PROGRAMMES.map(programme => ({
    name: programme.name,
    about: null,
    washes: programme.use === 'wash' || programme.use === 'washdry',
    dries: programme.use === 'dry' || programme.use === 'washdry',
    dryness: programme.level ?? null,
    fabrics: programme.fabrics,
    special: programme.special ?? null,
    action: programme.action,
    temps: programme.temps,
    maxTemp: null,
    maxSpin: programme.spin ?? null,
    maxKg: programme.kg ?? null,
    minutes: programme.minutes ?? null,
    quick: !!programme.quick,
    softener: programme.softener ?? null,
    page: programme.page!,
  })),
};
/** The maker's site: a support page with several PDFs, and the manual itself. */
export async function startMaker() {
  const pdf = await manualPdf();
  const other = await manualPdf({ model: 'ZZ 100' });
  const server = http.createServer((q, s) => {
    if (q.url === '/manuals/wx840_en.pdf' || q.url === '/manuals/zz100_en.pdf') {
      s.writeHead(200, { 'content-type': 'application/pdf' });
      return s.end(q.url.includes('zz') ? other : pdf);
    }
    if (q.url !== '/support/wx840') {
      s.writeHead(404);
      return s.end();
    }
    s.writeHead(200, { 'content-type': 'text/html' });
    s.end(
      '<html><h1>WX 840</h1><a href="/docs/energy-label.pdf">Energy label</a><a href="/manuals/wx840_en.pdf">Instruction manual WX 840 (English)</a></html>',
    );
  });
  await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url,
    env: {} as Record<string, string>,
    close: () =>
      new Promise<void>(ok => {
        server.closeAllConnections();
        server.close(() => ok());
      }),
  };
}
/** Answers for the stand-in for Claude. */
export const answersFor = (site: string) => ({
  'identify-machine': { brand: 'Norda', model: 'WX 840', kg: 8, washer: true },
  'find-manual': {
    manuals: [
      {
        title: 'Norda WX 840 instruction manual',
        url: site + '/support/wx840',
        exact: true,
        language: 'English',
      },
    ],
    series: false,
    models: [],
  },
  'read-manual': READING,
});
