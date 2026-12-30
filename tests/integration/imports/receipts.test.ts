import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseReceiptLines } from '../../../server/features/imports/intake/receipt-lines.ts';
import { eml, LETTERS } from '../../fakes/imap.ts';
import { pdf } from '../../fakes/rig.ts';
import { type Shopping, startShopping } from '../../fixtures/shopping.ts';

const TILL = [
  'UNIQLO',
  '311 Oxford Street, London',
  'Receipt No: 778812345',
  '02/11/2026 14:31',
  '',
  'Merino crew neck jumper  M  39.90',
  'Slim fit jeans  32/32  34.90',
  'Ankle socks 3 pack  5.90',
  'Carrier bag  0.30',
  '',
  'Total  81.00',
  'Visa contactless  81.00',
  'VAT 20%  13.50',
];

let dresser: Shopping;

beforeEach(async () => {
  dresser = await startShopping();
});

const paste = (text: string) => dresser.post('/api/receipts', { text });

const upload = (name: string, type: string, data: Buffer) =>
  dresser.upload('/api/receipts', [{ name, type, data }]);

describe('a pasted receipt', () => {
  it('gives a draft for each garment, and none for socks and bags', async () => {
    const reply = await paste(TILL.join('\n'));

    expect(reply.status).toBe(200);
    const drafts = await dresser.drafts();
    const facts = drafts.map(({ item }) => [item.name, item.size, item.price]).sort();

    expect(facts).toEqual([
      ['Merino crew neck jumper', 'M', 39.9],
      ['Slim fit jeans', '32/32', 34.9],
    ]);
  });

  it('gives them the shop and the date of the receipt', async () => {
    const NOVEMBER = 10;
    await paste(TILL.join('\n'));

    const drafts = await dresser.drafts();

    expect(drafts).toHaveLength(2);

    for (const draft of drafts) {
      expect(draft).toMatchObject({
        state: 'ready',
        from: 'receipt',
        item: { store: 'Uniqlo', currency: 'GBP' },
      });
    }

    expect(new Date(drafts[0].orderedAt!).getMonth()).toBe(NOVEMBER);
    expect(drafts[0].item.src?.price).toMatch(/receipt|guess/);
  });

  it('adds nothing the second time, and says so', async () => {
    await paste(TILL.join('\n'));
    await dresser.drafts();

    await paste(TILL.join('\n'));

    const drafts = await dresser.drafts();
    expect(drafts).toHaveLength(3);
    const failed = drafts.find(({ state }) => state === 'failed');
    expect(failed?.error).toContain('You already have everything');
  });

  it('can be added again after its garments were discarded', async () => {
    await paste(TILL.join('\n'));

    const [jeans, jumper] = (await dresser.drafts()).sort((a, b) =>
      b.item.name!.localeCompare(a.item.name!),
    );

    await dresser.delete(`/api/drafts/${jeans.id}`);

    await paste(TILL.join('\n'));

    const drafts = await dresser.drafts();

    expect(drafts.map(({ item }) => item.name).sort()).toEqual([
      'Merino crew neck jumper',
      'Slim fit jeans',
    ]);

    expect(drafts.some(({ id }) => id === jumper.id)).toBe(true);
  });

  it('adds nothing when discarding was undone', async () => {
    await paste(TILL.join('\n'));
    const [first] = await dresser.drafts();
    const { undo } = (await dresser.delete(`/api/drafts/${first.id}`)).body;
    await dresser.post(`/api/undo/${undo}`);

    await paste(TILL.join('\n'));

    const drafts = await dresser.drafts();
    expect(drafts.filter(({ state }) => state === 'ready')).toHaveLength(2);
  });

  it('gives no date of purchase when none is printed', async () => {
    const undated = 'ARKET\nLinen shirt  M  59.00\nTotal  59.00';
    await paste(undated);

    const [draft] = await dresser.drafts();
    expect(draft.item.price).toBe(59);
    expect(draft.item.bought).toBeUndefined();
    expect(draft.orderedAt).toBeUndefined();

    await paste(undated);
    expect(await dresser.drafts()).toHaveLength(2);
  });

  it('adds nothing when it is a return', async () => {
    await paste('ZARA\nRefund\nBlack dress  M  39.95\nRefunded  39.95');

    const [draft, ...others] = await dresser.drafts();
    expect(others).toHaveLength(0);
    expect(draft).toMatchObject({ state: 'failed', error: expect.stringContaining('return') });
  });

  it('is refused when there is nothing in it', async () => {
    expect((await paste(' ')).status).toBe(400);
  });
});

describe('an uploaded file', () => {
  it('is read when it is a PDF with text', async () => {
    const reply = await upload('receipt.pdf', 'application/pdf', pdf(TILL));

    expect(reply.status).toBe(200);
    const names = (await dresser.drafts()).map(({ item }) => item.name).sort();
    expect(names).toEqual(['Merino crew neck jumper', 'Slim fit jeans']);
  });

  it('is read when it is a saved email, with its pictures, and not kept', async () => {
    const letter = LETTERS.zara;
    const html = letter.html!.replaceAll('{shop}', dresser.shop.url);

    await upload('receipt.pdf', 'application/pdf', pdf(TILL));
    await upload('zara.eml', 'message/rfc822', eml({ ...letter, html }));

    const drafts = (await dresser.drafts()).filter(({ orderId }) => orderId === '53912345678');
    expect(drafts).toHaveLength(2);
    expect(drafts.every(({ item }) => item.photos?.shop)).toBe(true);
    const inbox = join(dresser.dir, 'media', 'inbox');
    expect(existsSync(inbox) ? readdirSync(inbox) : []).toHaveLength(0);
  });

  it('says what to do when it is a scan and there is no key', async () => {
    await upload('scan.pdf', 'application/pdf', pdf([]));

    expect((await dresser.drafts())[0]).toMatchObject({
      state: 'failed',
      error: expect.stringContaining('scan without text'),
    });
  });

  it('is refused when it is no picture', async () => {
    const program = Buffer.from('MZ not a picture');

    expect((await upload('a.exe', 'application/octet-stream', program)).status).toBe(415);
  });
});

describe('a photo of a receipt', () => {
  const aPrintedReceipt = () => {
    const lines = TILL.map(
      (line, i) => `<text x="50" y="${90 + i * 60}" xml:space="preserve">${line}</text>`,
    );
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1100"><rect width="900" height="1100" fill="#f6f4ee"/><g font-family="Courier, monospace" font-size="30" fill="#222">${lines.join('')}</g></svg>`;
    return sharp(Buffer.from(svg)).jpeg().toBuffer();
  };

  it('is not read without a key, and it says what to do', async () => {
    await upload('r.jpg', 'image/jpeg', await aPrintedReceipt());

    const [draft] = await dresser.drafts();

    expect(draft).toMatchObject({
      state: 'failed',
      error: expect.stringContaining('Paste the text'),
    });
  });

  it('is read by a model with a key, and stays with the garments', async () => {
    const aLine = (details: object) => ({
      brand: null,
      colour: 'Navy',
      size: 'M',
      currency: 'GBP',
      code: null,
      quantity: 1,
      wearable: true,
      picture: null,
      ...details,
    });

    dresser.useAI();

    dresser.ai.answers.receipt = {
      kind: 'order',
      shop: 'Uniqlo',
      orderId: '778812345',
      date: '2026-11-02',
      lines: [
        aLine({ name: 'Merino crew neck jumper', price: 39.9 }),
        aLine({ name: 'Carrier bag', price: 0.3, wearable: false }),
      ],
    };

    const photo = await sharp({
      create: { width: 500, height: 800, channels: 3, background: '#eee' },
    })
      .jpeg()
      .toBuffer();

    await upload('r.jpg', 'image/jpeg', photo);

    const drafts = await dresser.drafts();
    expect(drafts).toHaveLength(1);

    expect(drafts[0]).toMatchObject({
      orderId: '778812345',
      item: { name: 'Merino crew neck jumper', store: 'Uniqlo', src: { price: 'receipt' } },
    });

    expect(drafts[0].item.photos?.more).toHaveLength(1);
    expect(dresser.ai.calls.find(({ what }) => what === 'receipt')?.images).toBe(1);
  });
});

it.each(['return', 'cancel'])('adds nothing from a photo of a %s', async kind => {
  const line = {
    name: 'Black dress',
    brand: null,
    colour: null,
    size: 'M',
    price: 39.95,
    currency: 'GBP',
    code: null,
    quantity: 1,
    wearable: true,
    picture: null,
  };

  dresser.useAI();
  dresser.ai.answers.receipt = { kind, shop: 'Zara', orderId: null, date: null, lines: [line] };
  const photo = sharp({ create: { width: 500, height: 800, channels: 3, background: '#eee' } });

  await upload('r.jpg', 'image/jpeg', await photo.jpeg().toBuffer());

  const [draft, ...others] = await dresser.drafts();
  expect(others).toHaveLength(0);
  expect(draft).toMatchObject({ state: 'failed', error: expect.stringContaining('return') });
});

describe('a till that prints no currency beside its prices', () => {
  it('is read with the currency of the total', () => {
    const [shirt] = parseReceiptLines('OXFORD SHIRT M 29,90 A\nSUMME 29,90 EUR', 'GBP');

    expect(shirt).toMatchObject({
      name: 'Oxford shirt',
      size: 'M',
      price: 29.9,
      currency: 'EUR',
    });
  });
});
