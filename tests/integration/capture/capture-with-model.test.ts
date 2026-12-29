import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Fibre, Item, ItemPhotos } from '../../../domain/types.ts';
import type { LabelAnswer } from '../../../server/features/capture/care-label.schema.ts';
import { stopCutout } from '../../../server/features/capture/cutout.ts';
import { type FakeAI, startFakeAI } from '../../fakes/ai.ts';
import { startDresser, type TestDresser } from '../../fixtures/dresser.ts';
import { withEnv } from '../../fixtures/environment.ts';
import { aLabelAnswer } from '../../fixtures/label.ts';

let dresser: TestDresser;
let claude: FakeAI;

beforeEach(async () => {
  claude = await startFakeAI({ label: aLabelAnswer() });

  withEnv({
    MODELS_DIR: '/no-models-here',
    ANTHROPIC_BASE_URL: claude.url,
    ANTHROPIC_API_KEY: 'fake',
  });

  dresser = await startDresser({ modules: ['capture'], jobs: true });
});

afterEach(async () => {
  stopCutout();
  await dresser.close();
  await claude.close();
});

const LABEL = [
  '98% COTTON',
  '2% ELASTANE',
  'MACHINE WASH 30°C',
  'DO NOT BLEACH',
  'DO NOT TUMBLE DRY',
  'SIZE M',
];

function getPicture(lines: string[]) {
  const text = lines.map(
    (line, i) =>
      `<text x="70" y="${110 + i * 80}" font-family="Helvetica,Arial,sans-serif" font-size="46" fill="#222">${line}</text>`,
  );

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${lines.length * 80 + 120}"><rect width="100%" height="100%" fill="#f4f1e8"/>${text.join('')}</svg>`;
  return sharp(Buffer.from(svg)).jpeg().toBuffer();
}

async function savePicture(kind: string, lines = LABEL) {
  const { id } = await dresser.server.media.save(await getPicture(lines), kind);
  return id;
}

async function addItem(details: Partial<Item>): Promise<Item> {
  const added = await dresser.post('/api/items', { type: 'tee', name: 'Tee', ...details });
  return added.body.data;
}

const scanLabel = async ({ id }: Item, lines = LABEL) =>
  dresser.post(`/api/items/${id}/label`, { media: await savePicture('label', lines) });

async function readDraft(photos: ItemPhotos) {
  const started = await dresser.post('/api/drafts', { photos });
  await dresser.jobsDone();
  return dresser.server.store.getOrFail('draft', started.body.data.id);
}

const claudeReads = (details: Partial<LabelAnswer>) =>
  Object.assign(claude.answers, { label: aLabelAnswer(details) });

const getShell = (...fibres: Fibre[]): LabelAnswer['parts'] => [{ part: 'shell', fibres }];

const cottonAndElastane = (cotton: number, elastane: number) =>
  getShell({ fibre: 'cotton', pct: cotton }, { fibre: 'elastane', pct: elastane });

describe('a label scanned for a garment', () => {
  const claudeReadsAll = () =>
    claudeReads({
      parts: cottonAndElastane(98, 2),
      wash: 'machine',
      temp: 30,
      tumble: false,
      iron: 'low',
      bleach: false,
      size: 'M',
    });

  it('does not replace what the person typed', async () => {
    claudeReadsAll();
    const comp: Fibre[] = [{ fibre: 'cotton', pct: 100 }];
    const item = await addItem({ comp, size: 'L', src: { comp: 'you', size: 'you' } });

    const scanned = await scanLabel(item);

    expect(scanned.body.data).toMatchObject({
      comp,
      size: 'L',
      src: { comp: 'you', size: 'you' },
      care: { wash: 'machine', temp: 30, iron: 1 },
    });
  });

  it('replaces what was scanned before', async () => {
    claudeReadsAll();
    const item = await addItem({ size: 'S', src: { size: 'label' } });

    const scanned = await scanLabel(item);

    expect(scanned.body.data).toMatchObject({ size: 'M', src: { size: 'label', comp: 'guess' } });
  });

  it('is shown to Claude once, as one picture', async () => {
    claudeReadsAll();

    await scanLabel(await addItem({}));

    const asked = claude.calls.filter(call => call.what === 'label');
    expect(asked).toHaveLength(1);
    expect(claude.calls[0].images).toBe(1);
  });
});

describe('a label on which nothing can be read', () => {
  it('leaves the garment as it is and asks for a new photo', async () => {
    const item = await addItem({ size: 'M', src: { size: 'label' } });

    const scanned = await scanLabel(item, []);

    expect(scanned.status).toBe(422);
    expect(scanned.body.code).toBe('unreadable');
    expect(dresser.server.store.getOrFail('item', item.id).size).toBe('M');
  });

  it('gives a draft the same note', async () => {
    const draft = await readDraft({ label: await savePicture('label') });

    expect(draft.notes).toEqual(['Retake the label, flat and close']);
  });

  it('is not blamed on the photo when there is no key', async () => {
    withEnv({ ANTHROPIC_API_KEY: undefined });
    const NOT_READ = 'Labels are not read on this server. Enter fibres and care by hand.';

    const scanned = await scanLabel(await addItem({}));
    expect(scanned).toMatchObject({ status: 409, body: { code: 'no_reader', error: NOT_READ } });

    const draft = await readDraft({ label: await savePicture('label') });
    expect(draft.notes).toContain(NOT_READ);
    expect(draft.item.photos?.label).toBeTruthy();
  });
});

describe('a label while the AI has no credit left', () => {
  const USED_UP = 'The AI credit or limit of this server is used up.';

  beforeEach(() => {
    claude.odd.push({ status: 402, message: 'Insufficient credits' });
  });

  it('is not blamed on the photo of a garment', async () => {
    const scanned = await scanLabel(await addItem({}));

    expect(scanned.status).toBe(422);
    expect(scanned.body.error).toBe(USED_UP);
  });

  it('is not blamed on the photo of a draft', async () => {
    const draft = await readDraft({ label: await savePicture('label') });

    expect(draft.notes).toEqual([USED_UP]);
  });

  it('is said once when the garment could not be read either', async () => {
    claude.odd.push({ status: 402, message: 'Insufficient credits' });

    const draft = await readDraft({
      front: await savePicture('front'),
      label: await savePicture('label'),
    });

    expect(draft.notes?.filter(note => note === USED_UP)).toHaveLength(1);
  });
});

describe('a draft read with Claude', () => {
  it('gets a type and a name, and only the doubts are asked', async () => {
    const draft = await readDraft({ front: await savePicture('front') });

    expect(draft).toMatchObject({
      state: 'ready',
      item: { type: 'shirt', name: 'Oxford shirt', src: { type: 'photo', name: 'guess' } },
    });

    expect(draft.unsure).toContain('name');
    expect(draft.unsure).not.toContain('type');
    expect(draft.item.comp).toBeUndefined();
  });

  it('asks to check fibres and care, also when the label looks fine', async () => {
    claudeReads({ parts: cottonAndElastane(98, 2), wash: 'machine', temp: 40, size: 'M' });

    const draft = await readDraft({ label: await savePicture('label') });

    expect(draft.item).toMatchObject({ care: { temp: 40 }, src: { comp: 'label', care: 'label' } });
    expect(draft.unsure).toEqual(expect.arrayContaining(['comp', 'care']));
    expect(draft.unsure).not.toContain('size');
  });

  it('still becomes ready when Claude refuses the key', async () => {
    withEnv({ ANTHROPIC_API_KEY: 'wrong' });

    const draft = await readDraft({
      front: await savePicture('front'),
      label: await savePicture('label'),
    });

    expect(draft.state).toBe('ready');
    expect(draft.unsure).toEqual(expect.arrayContaining(['type', 'name']));
    expect(draft.notes?.length).toBeGreaterThan(0);
  });
});
