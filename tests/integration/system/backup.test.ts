import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ZipArchive } from 'archiver';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as yauzl from 'yauzl';
import type { State } from '../../../domain/types.ts';
import { runAsUser } from '../../../server/current-user.ts';
import { addMemory, listMemories } from '../../../server/features/assistant/memory.ts';
import { nightly } from '../../../server/features/system/backup/database-copies.ts';
import { toCsv } from '../../../server/features/system/backup/export.ts';
import type { MediaRow } from '../../../server/storage/media.ts';
import { startDresser, type TestDresser } from '../../fixtures/dresser.ts';
import { CLOTHES } from '../../fixtures/nothing-on.ts';
import { anItem } from '../../fixtures/wardrobe.ts';

const MB = 2 ** 20;

let dresser: TestDresser;

beforeEach(async () => {
  dresser = await startDresser({ modules: ['system'] });
});

afterEach(() => dresser.close());

const moveToAnotherServer = async () => {
  await dresser.close();
  dresser = await startDresser({ modules: ['system'] });
};

type ZipEntry = [name: string, content: string | Buffer, isStored?: boolean];

interface BackupData {
  version: number;
  settings: Record<string, unknown>;
  dryer?: unknown;
  docs: {
    item: Record<string, unknown>[];
    outfit?: unknown[];
    trip?: unknown[];
    flatlay?: unknown[];
  };
  spend?: unknown;
  skips?: unknown;
  emptied?: unknown;
  memories?: unknown;
  media: { bytes: number }[];
}

const getZip = async (...entries: ZipEntry[]) => {
  const zip = new ZipArchive({});
  const parts: Buffer[] = [];
  zip.on('data', part => parts.push(part));
  const ended = new Promise(resolve => zip.on('end', resolve));

  for (const [name, content, store] of entries) {
    zip.append(content, { name, store } as Parameters<typeof zip.append>[1]);
  }

  await zip.finalize();
  await ended;
  return Buffer.concat(parts);
};

const unzip = async (zip: Buffer) => {
  const files = new Map<string, Buffer>();
  const opened = await yauzl.fromBufferPromise(zip, { lazyEntries: true });

  for await (const entry of opened.eachEntry()) {
    const parts: Buffer[] = [];

    for await (const part of await opened.openReadStreamPromise(entry)) {
      parts.push(part as Buffer);
    }

    files.set(entry.fileName, Buffer.concat(parts));
  }

  return files;
};

const download = async (url: string) => {
  const response = await dresser.server.app.inject({
    url,
    headers: { 'x-dresser': '1', cookie: dresser.cookie },
  });

  return { status: response.statusCode, headers: response.headers, bytes: response.rawPayload };
};

const exportBackup = async () => (await download('/api/export')).bytes;

const restore = (zip: Buffer) =>
  dresser.upload('/api/restore', [{ name: 'dresser.zip', type: 'application/zip', data: zip }]);

const filesIn = (folder: string) => {
  const path = join(dresser.dir, folder);
  return existsSync(path) ? readdirSync(path) : [];
};

const furnish = async (): Promise<MediaRow> => {
  const { media, secrets, store } = dresser.server;
  await dresser.post('/api/sample');

  const photo = await sharp({
    create: { width: 900, height: 1100, channels: 3, background: '#26304f' },
  })
    .jpeg()
    .toBuffer();

  const picture = await media.save(photo, 'front');

  await dresser.patch(`/api/items/${CLOTHES.navyJumper}`, {
    photos: { front: picture.id },
    notes: '=HYPERLINK("http://x")',
  });

  await dresser.post('/api/wear', { ids: [CLOTHES.navyJumper, CLOTHES.indigoJeans] });
  await dresser.post('/api/return', {});

  await dresser.patch('/api/settings', {
    name: 'Sam',
    calendars: ['https://cal.example/private-abc/basic.ics'],
    ntfy: 'https://ntfy.sh/my-secret-topic',
  });

  secrets.set('mail', JSON.stringify({ user: 'sam', pass: 'gem-secret-value-1' }));

  store.change(() => {
    store.setValue('skips', { 's6,s16': [1, 2] });
    store.setValue('emptied', ['l1', '1798550606024']);
    store.setZones([{ zone: 'Asia/Tokyo', from: 1000 }]);
  });

  addMemory(dresser.server, 'Hates ironing');
  store.markHandled('mail:order-1');
  return picture;
};

describe('a backup', () => {
  let picture: MediaRow;

  beforeEach(async () => {
    picture = await furnish();
  });

  it('is a zip with the date in its name', async () => {
    const { status, headers } = await download('/api/export');

    expect(status).toBe(200);
    expect(headers['content-type']).toBe('application/zip');
    expect(headers['content-disposition']).toMatch(/dresser-\d{4}-\d\d-\d\d\.zip/);
  });

  it('holds everything but the secrets', async () => {
    const files = await unzip(await exportBackup());

    expect([...files.keys()].sort()).toEqual(
      ['README.txt', 'dresser.json', 'items.csv', `pictures/${picture.id}.jpg`].sort(),
    );

    const data = files.get('dresser.json')!.toString();

    for (const secret of ['private-abc', 'secret-topic', 'gem-secret', 'secret:mail', 'password']) {
      expect(data).not.toContain(secret);
    }
  });

  describe('restored on another server', () => {
    let before: State;
    let backup: Buffer;
    let oldCookie: string;

    beforeEach(async () => {
      before = await dresser.state();
      backup = await exportBackup();
      oldCookie = dresser.cookie;
      await moveToAnotherServer();
      await dresser.patch('/api/settings', { ntfy: 'https://ntfy.sh/kept-here' });
      await dresser.post('/api/items', { name: 'Only here', type: 'tee' });
    });

    it('brings back all the clothes and their history, in place of what was there', async () => {
      const answer = await restore(backup);

      expect(answer.body).toMatchObject({
        ok: true,
        data: { items: before.items.length, pictures: 1, logs: 1 },
      });

      const after = await dresser.state();
      const byId = ({ items }: State) => Object.fromEntries(items.map(item => [item.id, item]));
      expect(byId(after)).toEqual(byId(before));
      expect(after.log).toEqual(before.log);

      expect(dresser.server.store.markHandled('mail:order-1'), 'an order is not read twice').toBe(
        false,
      );
    });

    describe('sent in pieces', () => {
      const PIECE = 7000;
      const UPLOAD = 'upload-1';

      const sendPieces = async (count: number) => {
        for (let part = 0; part < count; part++) {
          const answer = await dresser.server.app.inject({
            method: 'PUT',
            url: `/api/restore/${UPLOAD}/${part}`,
            headers: {
              'x-dresser': '1',
              cookie: dresser.cookie,
              'content-type': 'application/octet-stream',
            },
            payload: backup.subarray(part * PIECE, (part + 1) * PIECE),
          });

          expect(answer.statusCode).toBe(200);
        }
      };

      it('brings back the same, and leaves no pieces behind', async () => {
        const parts = Math.ceil(backup.length / PIECE);
        await sendPieces(parts);
        const answer = await dresser.post(`/api/restore/${UPLOAD}`, { parts });

        expect(answer.body.data).toMatchObject({ items: before.items.length, pictures: 1 });
        expect((await dresser.state()).items).toHaveLength(before.items.length);
        expect(await dresser.server.media.files.list('u/owner/restore/')).toEqual([]);
      });

      it('changes nothing when a piece is missing', async () => {
        const parts = Math.ceil(backup.length / PIECE);
        await sendPieces(parts - 1);

        expect((await dresser.post(`/api/restore/${UPLOAD}`, { parts })).status).toBe(400);
        expect((await dresser.state()).items.map(item => item.name)).toContain('Only here');
      });
    });

    it('brings back a trip with underwear ticked off and a very long shop address', async () => {
      const url = `https://shop.example/tee?from=${'x'.repeat(5000)}`;
      const tee = (await dresser.post('/api/items', { type: 'tee', name: 'Tee' })).body.data.id;
      const packed = [tee, 'basic:Underwear and socks'];
      const { store } = dresser.server;
      const trip = { place: 'Lisbon', from: Date.now(), days: 3, packed };
      const { body } = await dresser.post('/api/trips', trip);

      runAsUser('owner', () =>
        store.change(() => {
          store.save('item', { ...store.getOrFail('item', tee), url });
        }),
      );

      const later = await exportBackup();
      await moveToAnotherServer();
      expect((await restore(later)).status).toBe(200);

      const after = await dresser.state();
      expect(after.trips.find(({ id }) => id === body.data.id)?.packed).toEqual(packed);
      expect(after.items.find(({ id }) => id === tee)?.url).toBe(url);
    });

    it('brings back a shop address that was typed without its slashes', async () => {
      const url = 'https:shop.example/tee';
      const added = await dresser.post('/api/items', { type: 'tee', name: 'Tee', url });
      expect(added.status).toBe(200);

      const later = await exportBackup();
      await moveToAnotherServer();
      expect((await restore(later)).status).toBe(200);

      const { items } = await dresser.state();
      expect(items.find(({ id }) => id === added.body.data.id)?.url).toBe(url);
    });

    it('brings back what the assistant remembers', async () => {
      await restore(backup);

      const memories = runAsUser('owner', () => listMemories(dresser.server));
      expect(memories.map(memory => memory.text)).toEqual(['Hates ironing']);
    });

    it('brings back saved outfits, and which ones were passed over', async () => {
      await restore(backup);

      const after = await dresser.state();
      expect(after.outfits.length).toBeGreaterThan(0);
      expect(after.outfits).toEqual(before.outfits);
      expect(after.skips).toEqual({ 's6,s16': [1, 2] });
    });

    it('remembers which washes were taken out of the machine', async () => {
      await restore(backup);

      expect((await dresser.state()).emptied).toEqual(['l1', '1798550606024']);
    });

    it('brings back the time zones the days belong to', async () => {
      await restore(backup);

      expect((await dresser.state()).zones).toEqual([{ zone: 'Asia/Tokyo', from: 1000 }]);
    });

    it('leaves the person in the zone they are in now', async () => {
      await dresser.post('/api/zone', { zone: 'Europe/London' });
      await restore(backup);

      expect((await dresser.state()).zones).toEqual([
        { zone: 'Asia/Tokyo', from: 1000 },
        { zone: 'Europe/London', from: expect.any(Number) },
      ]);
    });

    it('takes a backup that was unzipped and zipped again inside its folder', async () => {
      const inside = [...(await unzip(backup))].map(
        ([name, content]): ZipEntry => [`dresser-2026-12-29/${name}`, content],
      );

      const zippedAgain = await getZip(
        ['dresser-2026-12-29/.DS_Store', 'x'],
        ['dresser-2026-12-29/pictures/', ''],
        ...inside,
        ['__MACOSX/dresser-2026-12-29/._dresser.json', 'x'],
      );

      const answer = await restore(zippedAgain);

      expect(answer.body).toMatchObject({ ok: true, data: { items: before.items.length } });
      const { bytes } = await download(`/media/${picture.id}`);
      expect(bytes.equals((await unzip(backup)).get(`pictures/${picture.id}.jpg`)!)).toBe(true);
    });

    it('brings back the settings, but keeps the private addresses of this server', async () => {
      await restore(backup);

      expect((await dresser.state()).settings).toMatchObject({
        name: 'Sam',
        ntfy: 'https://ntfy.sh/kept-here',
        calendars: [],
      });
    });

    it('brings back the pictures, byte for byte', async () => {
      await restore(backup);

      const { status, bytes } = await download(`/media/${picture.id}`);
      expect(status).toBe(200);
      const original = (await unzip(backup)).get(`pictures/${picture.id}.jpg`)!;
      expect(bytes.equals(original)).toBe(true);
    });

    it('keeps a copy from before, and leaves nothing else behind', async () => {
      await restore(backup);

      const copies = filesIn('backups').filter(name => name.startsWith('before-restore-'));
      expect(copies).toHaveLength(1);
      expect(filesIn('restore-tmp')).toEqual([]);
    });

    it('keeps the last two of those copies for each person', async () => {
      const copies = dresser.server.media.files;
      const ofAnother = 'backups/before-restore-2026-06-09-0000aaaa-abcde.db';
      await copies.put(ofAnother, Buffer.from('x'));

      for (let time = 0; time < 4; time++) {
        expect((await restore(backup)).status).toBe(200);
      }

      const kept = filesIn('backups').filter(name => name.startsWith('before-restore-'));
      expect(kept).toHaveLength(3);
      expect(`backups/${kept[0]}`).toBe(ofAnother);
    });

    it('keeps the pictures that the copies it keeps still need', async () => {
      const { json } = await takeApart(backup);

      const withoutPictures = edited(json, data => {
        data.media = [];
      });

      const other = await getZip(['dresser.json', withoutPictures]);

      for (const zip of [backup, backup, other, other]) {
        expect((await restore(zip)).status).toBe(200);
      }

      const key = dresser.server.media.getKey(picture);
      expect(await dresser.server.media.files.head(key)).toBeTruthy();
    });

    it('needs a sign-in of its own', () => {
      expect(dresser.cookie).not.toBe(oldCookie);
    });
  });
});

interface TakenApart {
  zip: Buffer;
  json: string;
  pictureName: string;
  picture: Buffer;
}

const takeApart = async (zip: Buffer): Promise<TakenApart> => {
  const files = await unzip(zip);
  const [pictureName, picture] = [...files].find(([name]) => name.startsWith('pictures/'))!;
  return { zip, json: files.get('dresser.json')!.toString(), pictureName, picture };
};

const edited = (json: string, edit: (data: BackupData) => void) => {
  const data: BackupData = JSON.parse(json);
  edit(data);
  return JSON.stringify(data);
};

const withData = ({ json, pictureName, picture }: TakenApart, edit: (data: BackupData) => void) =>
  getZip(['dresser.json', edited(json, edit)], [pictureName, picture, true]);

describe('a backup of an earlier version', () => {
  const DRYER = {
    brand: 'Norda',
    model: 'T 1',
    spins: [],
    drawer: {},
    programmes: [
      {
        id: 'c',
        name: 'Cupboard Dry',
        use: 'dry',
        fabrics: ['cotton'],
        action: 'normal',
        temps: [],
        level: 'cupboard',
        kg: 7,
        minutes: 90,
        unsure: [],
        by: 'you',
      },
    ],
    notes: [],
    state: 'ready',
    at: 1,
  };

  let itemCount: number;
  let restored: State;

  beforeEach(async () => {
    await furnish();
    const backup = await takeApart(await exportBackup());

    const oldBackup = await withData(backup, data => {
      delete data.docs.outfit;
      delete data.skips;
      delete data.emptied;
      delete data.memories;
      delete data.settings.washDays;
      data.settings.washDay = 6;
      data.dryer = DRYER;
      data.spend = [{ at: 1, what: 'label', usd: 0.04 }];

      data.docs.flatlay = [
        {
          id: 'f1',
          itemId: CLOTHES.navyJumper,
          state: 'failed',
          candidates: [],
          created: 1,
          cost: 0.03,
        },
      ];

      itemCount = data.docs.item.length;
      data.docs.item.push({ ...data.docs.item[0], id: 'sock1', type: 'socks', photos: {} });
    });

    const answer = await restore(oldBackup);

    expect(answer.status).toBe(200);
    restored = await dresser.state();
  });

  it('has its one wash day taken over', () => {
    expect(restored.settings.washDays).toEqual([6]);
  });

  it('comes back without what was spent, which is not counted any more', () => {
    const flatLay = dresser.server.store.getAll('flatlay').find(({ id }) => id === 'f1');

    expect(flatLay).toBeDefined();
    expect(flatLay).not.toHaveProperty('cost');
  });

  it('comes back without the socks, which are not kept', () => {
    expect(restored.items).toHaveLength(itemCount);
  });

  it('comes back without outfits, which it did not have yet', () => {
    expect(restored.outfits).toEqual([]);
  });

  it('leaves what the assistant remembers as it is', () => {
    const memories = runAsUser('owner', () => listMemories(dresser.server));

    expect(memories.map(memory => memory.text)).toEqual(['Hates ironing']);
  });

  it('brings back both machines', () => {
    expect(restored.dryer).toMatchObject({ model: 'T 1' });

    expect(restored.settings.dries).toContainEqual(
      expect.objectContaining({ name: 'Cupboard Dry', kg: 7 }),
    );

    expect(restored.machine!.sample).toBe(true);
  });
});

describe('a zip that is not a good backup', () => {
  const climbingOut = async ({ json }: TakenApart) => {
    const zip = await getZip(['dresser.json', json], ['pictures/xxxx.sh', 'boom']);
    const patched = zip.toString('latin1').replaceAll('pictures/xxxx.sh', '../../../../a.sh');
    return Buffer.from(patched, 'latin1');
  };

  const withFlippedByte = ({ zip, picture }: TakenApart) => {
    const torn = Buffer.from(zip);
    torn[zip.indexOf(picture) + 700] ^= 0xff;
    return torn;
  };

  const BAD_ZIPS: [string, RegExp, (good: TakenApart) => Buffer | Promise<Buffer>][] = [
    ['is not a zip', /isn’t a zip/, () => Buffer.from('hello')],
    ['is cut short', /isn’t a zip|damaged/, ({ zip }) => zip.subarray(0, zip.length - 300)],
    ['has a path that climbs out', /changed by something else|didn’t put there/, climbingOut],
    [
      'holds files of a stranger',
      /didn’t put there/,
      ({ json }) => getZip(['dresser.json', json], ['run.sh', 'x']),
    ],
    [
      'holds two folders',
      /didn’t put there/,
      ({ json }) => getZip(['one/dresser.json', json], ['two/dresser.json', json]),
    ],
    ['has no data', /no dresser.json/, () => getZip(['items.csv', 'x'])],
    [
      'is a bomb',
      /far too large/,
      ({ json }) => getZip(['dresser.json', json], ['items.csv', Buffer.alloc(40 * MB)]),
    ],
    [
      'has a picture that is a bomb',
      /far too large/,
      ({ json }) =>
        getZip(['dresser.json', json], ['pictures/mabcdefgh.png', Buffer.alloc(20 * MB)]),
    ],
    ['has a flipped byte', /damaged/, withFlippedByte],
    ['has data that is not JSON', /can’t be read/, () => getZip(['dresser.json', '{"format":'])],
    [
      'is from a newer version',
      /newer version/,
      good =>
        withData(good, data => {
          data.version = 2;
        }),
    ],
    [
      'has a link that is a script',
      /clothes in this backup don’t look right/,
      good =>
        withData(good, data => {
          data.docs.item[0].url = 'javascript:alert(1)';
        }),
    ],
    [
      'has a trip that is nowhere on earth',
      /in this backup don’t look right/,
      good =>
        withData(good, data => {
          data.docs.trip = [
            { id: 't1', place: 'Lisbon', from: 1, days: 1, acts: [], packed: [], lat: 'north' },
          ];
        }),
    ],
    ['misses a picture', /missing/, ({ json }) => getZip(['dresser.json', json])],
    [
      'has another picture in place of its own',
      /damaged/,
      ({ json, pictureName }) => {
        const data = edited(json, ({ media }) => {
          media[0].bytes = 4;
        });

        return getZip(['dresser.json', data], [pictureName, 'text', true]);
      },
    ],
    [
      'has a picture that its data does not know',
      /doesn’t mention/,
      ({ json, pictureName, picture }) =>
        getZip(
          ['dresser.json', json],
          [pictureName, picture, true],
          ['pictures/mzzzzzzzz.jpg', picture, true],
        ),
    ],
  ];

  it.each(BAD_ZIPS)('is refused and changes nothing when it %s', async (_what, reason, spoil) => {
    await furnish();
    const badZip = await spoil(await takeApart(await exportBackup()));
    const stateNow = async () => ({ ...(await dresser.state()), now: 0 });
    const before = await stateNow();
    expect(before.settings.name).toBe('Sam');

    const answer = await restore(badZip);

    expect(answer.status).toBe(400);
    expect(answer.body.error).toMatch(reason);
    expect(answer.body.error).toMatch(/Nothing was changed/);
    expect(await stateNow()).toEqual(before);
    expect(filesIn('backups')).toEqual([]);
  });
});

describe('nightly copies of the database', () => {
  const atFour = (day: number) => new Date(2026, 5, day, 4).getTime();

  const makeCopies = async (firstDay: number, lastDay: number) => {
    for (let day = firstDay; day <= lastDay; day++) {
      await nightly(dresser.server, atFour(day));
    }
  };

  it('are kept for seven nights, one for each', async () => {
    await makeCopies(1, 9);
    await nightly(dresser.server, atFour(9));

    const lastSeven = [3, 4, 5, 6, 7, 8, 9].map(day => `dresser-2026-06-0${day}.db`);
    expect(filesIn('backups').sort()).toEqual(lastSeven);
  });

  it('are not made before three', async () => {
    await makeCopies(1, 9);
    const before = filesIn('backups').sort();

    await nightly(dresser.server, new Date(2026, 5, 10, 1).getTime());

    expect(before).toHaveLength(7);
    expect(filesIn('backups').sort()).toEqual(before);
  });

  it('leave files of somebody else alone', async () => {
    await makeCopies(1, 9);
    writeFileSync(join(dresser.dir, 'backups', 'mine.txt'), 'x');

    await nightly(dresser.server, atFour(11));

    expect(filesIn('backups')).toContain('mine.txt');
  });

  it('are not mentioned in the app', async () => {
    await makeCopies(1, 1);

    expect((await dresser.get('/api/system')).body.data.backups).toBeUndefined();
  });
});

describe('the spreadsheet', () => {
  it('cannot run a formula, and keeps quotes and commas inside a cell', () => {
    const sheet = toCsv([anItem({ name: '=1+1', brand: 'A "B", C', notes: '-x', comp: [] })]);

    expect(sheet).toContain("'=1+1");
    expect(sheet).toContain('"A ""B"", C"');
    expect(sheet).toContain("'-x");
  });
});
