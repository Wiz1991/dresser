import type { Draft, Item, ItemPhotos } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { cutGarment } from './cut-garment.ts';
import { mergeFacts } from './merge-facts.ts';
import { drawIfNeeded } from './order-product-picture.ts';
import { chooseShade } from './shade.ts';
import { deletePicturesLater } from './unused-pictures.ts';

interface CutoutJob {
  draft: string;
  photo: string;
}

export const getOwnPhoto = ({ front, back }: ItemPhotos = {}) => front ?? back;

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

const findKept = ({ store }: AppContext, photo: string) =>
  store.getAll('item').find(item => getOwnPhoto(item.photos) === photo);

function drawKept(context: AppContext, photo: string) {
  const item = findKept(context, photo);
  if (item) {
    drawIfNeeded(context, item);
  }
}

async function cutLater(context: AppContext, { draft: draftId, photo }: CutoutJob) {
  const { store } = context;
  const isNeeded = !!store.get('draft', draftId) || !!findKept(context, photo);
  if (!isNeeded) {
    return;
  }

  const { item: cutout, why } = await cutGarment(context, photo);

  const isUsed = store.change(() => {
    const draft = store.get('draft', draftId);

    if (draft && getOwnPhoto(draft.item.photos) === photo) {
      store.save('draft', {
        ...draft,
        ...addCutout(draft, cutout),
        ...(why && { notes: [...new Set([...(draft.notes ?? []), why])] }),
      });

      return true;
    }

    const kept = findKept(context, photo);
    if (!kept || kept.photos.cut) {
      return false;
    }

    store.save('item', { ...withCutout(kept, cutout), updated: Date.now() });
    return true;
  }).data;

  if (!isUsed) {
    deletePicturesLater(context, cutout.photos);
  }

  drawKept(context, photo);
}

function addCutout({ item: before, unsure }: Draft, cutout: Partial<Item>) {
  const item = withCutout(before, cutout);
  const others = unsure.filter(fact => fact !== 'colour');

  if (item.src?.colour === 'guess') {
    return { item, unsure: [...others, 'colour'] };
  }

  return { item, unsure: before.colour ? unsure : others };
}

function withCutout<Some extends Partial<Item>>(item: Some, cutout: Partial<Item>): Some {
  if (!item.colour || !cutout.hex) {
    return mergeFacts(item, cutout);
  }

  const isSeen = item.src?.colour === 'photo' || item.src?.colour === 'guess';
  const shade = chooseShade(item.colour, { hex: cutout.hex, name: '' }).hex;

  return {
    ...item,
    photos: { ...item.photos, cut: cutout.photos?.cut },
    hex: isSeen ? shade : (item.hex ?? cutout.hex),
    pattern: item.pattern ?? cutout.pattern,
  };
}

export function addIdentified(
  now: Draft,
  before: Draft,
  identify: (draft: Draft) => Partial<Draft>,
): Partial<Draft> {
  const { photos, colour, hex, pattern, src } = now.item;
  const isMeasured = src?.colour === 'photo' || src?.colour === 'guess';
  const cut = photos?.cut;
  if (!cut || before.item.photos?.cut || !isMeasured) {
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
  const cutout = { photos: { cut }, colour, hex, pattern, src: { colour: src.colour } };
  return { ...identified, ...addCutout(identified, cutout) };
}
