import type { Draft, Item, ItemPhotos } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { measureGarment } from './cut-garment.ts';
import { mergeFacts } from './merge-facts.ts';
import { drawIfNeeded } from './order-product-picture.ts';
import { chooseShade } from './shade.ts';

interface CutoutJob {
  draft: string;
  photo: string;
}

export const getOwnPhoto = ({ front, back }: ItemPhotos = {}) => front ?? back;

export const isMeasured = ({ src }: Partial<Item>) =>
  src?.colour === 'photo' || src?.colour === 'guess';

export function startCutout({ jobs }: AppContext, draft: string, photo: string) {
  jobs.add('draft.cutout', { draft, photo }, { key: 'cutout:' + draft });
}

export const isCutoutPending = ({ jobs }: AppContext, draftId: string) =>
  jobs.getOpenJobs('draft.cutout').some(({ payload }) => payload.draft === draftId);

export function registerDraftCutouts(context: AppContext) {
  context.jobs.on('draft.cutout', (job: CutoutJob) => cutLater(context, job), {
    lane: 'cpu',
    tries: 2,
    dead: ({ photo }: CutoutJob) => drawKept(context, photo),
  });
}

const listKept = ({ store }: AppContext, photo: string) =>
  store.getAll('item').filter(item => getOwnPhoto(item.photos) === photo);

function drawKept(context: AppContext, photo: string) {
  const [item] = listKept(context, photo);
  if (item) {
    drawIfNeeded(context, item);
  }
}

async function cutLater(context: AppContext, { draft: draftId, photo }: CutoutJob) {
  const { store } = context;
  const isNeeded = !!store.get('draft', draftId) || listKept(context, photo).length > 0;
  if (!isNeeded) {
    return;
  }

  const { item: measured, why } = await measureGarment(context, photo);

  store.change(() => {
    const draft = store.get('draft', draftId);

    if (draft && getOwnPhoto(draft.item.photos) === photo) {
      store.save('draft', {
        ...draft,
        ...addMeasured(draft, measured),
        ...(why && { notes: [...new Set([...(draft.notes ?? []), why])] }),
      });

      return;
    }

    for (const kept of listKept(context, photo)) {
      store.save('item', { ...withMeasured(kept, measured), updated: Date.now() });
    }
  });

  drawKept(context, photo);
}

function addMeasured({ item: before, unsure }: Draft, measured: Partial<Item>) {
  const item = withMeasured(before, measured);
  const others = unsure.filter(fact => fact !== 'colour');

  if (item.src?.colour === 'guess') {
    return { item, unsure: [...others, 'colour'] };
  }

  return { item, unsure: before.colour ? unsure : others };
}

function withMeasured<Some extends Partial<Item>>(item: Some, measured: Partial<Item>): Some {
  if (!item.colour || !measured.hex) {
    return mergeFacts(item, measured);
  }

  const shade = chooseShade(item.colour, { hex: measured.hex, name: '' }).hex;

  return {
    ...item,
    hex: isMeasured(item) ? shade : (item.hex ?? measured.hex),
    pattern: item.pattern ?? measured.pattern,
  };
}

export function addIdentified(
  now: Draft,
  before: Draft,
  identify: (draft: Draft) => Partial<Draft>,
): Partial<Draft> {
  const { colour, hex, pattern, src } = now.item;

  if (isMeasured(before.item) || !isMeasured(now.item)) {
    return identify(now);
  }

  const unmeasured: Draft = {
    ...now,
    item: {
      ...now.item,
      colour: before.item.colour,
      hex: before.item.hex,
      pattern: before.item.pattern,
      src: { ...src, colour: before.item.src?.colour },
    },
  };

  const identified = { ...unmeasured, ...identify(unmeasured) };
  const measured = { colour, hex, pattern, src: { colour: src?.colour } };
  return { ...identified, ...addMeasured(identified, measured) };
}
