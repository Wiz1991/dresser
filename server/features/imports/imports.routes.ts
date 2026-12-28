// Everything that comes from outside: shop links and codes, order emails, receipts, size charts.

import { capitalise } from '../../../domain/clothes/names.ts';
import { type Item } from '../../../domain/types.ts';
import type { FeatureModule } from '../../context.ts';
import { type AppContext } from '../../context.ts';
import { setIntegrationStatus } from '../../integrations.ts';
import { type GarmentColour } from '../capture/colour.ts';
import { chooseShade } from '../capture/shade.ts';
import { getGmailAddress } from './gmail.ts';
import { markDraftFailed, READY, updateDraft } from './intake/drafts.ts';
import { handleLiftFailure, runLift } from './intake/lift-job.ts';
import { runLink } from './intake/link-job.ts';
import { runShop } from './intake/order-line-job.ts';
import { runReceipt } from './intake/receipt-job.ts';
import { deleteOldUploads, deleteUnusedMedia, deleteUploads } from './intake/uploads.ts';
import { lookupRoutes } from './lookup.routes.ts';
import { mailRoutes } from './mail.routes.ts';
import { isMailScanDue, runScan } from './mail.ts';
import { cutOutShopPicture } from './product/garment-pictures.ts';
import { receiptRoutes } from './receipts.routes.ts';
import { sizeChartRoutes } from './size-chart.routes.ts';

// The work in the background behind links, receipts and order emails.

// Job draft.cut: the garment without its background.

/** The draft may have become an item in the meantime. */
async function runCut(
  context: AppContext,
  { draft: draftId, shop }: { draft: string; shop: string },
) {
  const { store, media } = context;
  if (!media.getRow(shop)) {
    updateDraft(context, draftId, READY);
    return;
  }
  const { cut, colour } = await cutOutShopPicture(context, shop);
  const item = store.getAll('item').find(one => one.photos.shop === shop);
  if (store.get('draft', draftId)) {
    updateDraft(context, draftId, draft => ({
      ...(draft.state === 'working' ? READY : {}),
      item: withCutOut(draft.item, cut, colour),
    }));
  } else if (item && !item.photos.cut && cut) {
    store.change(() =>
      store.save('item', { ...withCutOut(item, cut, colour), updated: Date.now() }),
    );
  }
}

/** The item with its cut-out and what that shows of the colour. A colour that somebody named stays. */
function withCutOut<Some extends Partial<Item>>(
  item: Some,
  cut?: string,
  colour?: GarmentColour,
): Some {
  return {
    ...item,
    ...(cut && { photos: { ...item.photos, cut } }),
    ...(colour && coloursFrom(colour, item)),
  };
}

function coloursFrom(measured: GarmentColour, item: Partial<Item>): Partial<Item> {
  const isKnown = !!item.colour && item.src?.colour !== 'guess';
  const { hex, fits } = chooseShade(isKnown ? item.colour : undefined, measured);
  const mayHavePattern = !item.pattern || item.pattern === 'plain';
  return {
    hex,
    ...(!isKnown && { colour: capitalise(measured.name), src: { ...item.src, colour: 'photo' } }),
    ...(fits && measured.pattern && mayHavePattern && { pattern: measured.pattern }),
  };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function importJobs(context: AppContext) {
  draftJobs(context);
  liftJob(context);
  mailJobs(context);
  context.jobs.schedule(6 * HOUR, () => deleteUnusedMedia(context), 10 * MINUTE);
  context.jobs.schedule(DAY, () => deleteOldUploads(context), 15 * MINUTE);
}

function draftJobs(context: AppContext) {
  const { jobs } = context;
  const giveUp = (draftId: string, error: string) => {
    const isForPeople = /^[A-Z].*[.]$/.test(error);
    markDraftFailed(
      context,
      draftId,
      isForPeople ? error : 'This could not be finished. Try again.',
    );
  };
  const goOnWithout = (draftId: string) => {
    updateDraft(context, draftId, { state: 'ready', step: undefined });
  };
  jobs.on(
    'draft.link',
    async job => {
      await runLink(context, job);
    },
    { lane: 'net', tries: 3, retryOn: ['ai_down'], dead: (job, error) => giveUp(job.id, error) },
  );
  jobs.on('draft.shop', job => runShop(context, job), {
    lane: 'net',
    tries: 2,
    dead: job => goOnWithout(job.id),
  });
  jobs.on('draft.cut', job => runCut(context, job), {
    lane: 'cpu',
    tries: 1,
    dead: job => goOnWithout(job.draft),
  });
  jobs.on('draft.receipt', job => runReceipt(context, job), {
    lane: 'ai',
    tries: 3,
    dead: (job, error) => {
      giveUp(job.id, error);
      deleteUploads(context, job.files).catch(problem => context.log.error(problem));
    },
  });
}

function liftJob(context: AppContext) {
  context.jobs.on('draft.lift', job => runLift(context, job), {
    lane: 'img',
    tries: 20,
    dead: job => handleLiftFailure(context, job),
  });
}

function mailJobs(context: AppContext) {
  const { jobs, store } = context;
  // its own lane: a first scan takes minutes and must not hold up a link
  jobs.on('mail.scan', job => runScan(context, job), { lane: 'mail', tries: 4 });
  jobs.schedule(
    HOUR,
    () => {
      if (isMailScanDue(context)) {
        jobs.add('mail.scan', {}, { key: 'mail.scan' });
      }
    },
    1.5 * MINUTE,
  );
  // after somebody gave the permission: notes the address, then reads the last months
  jobs.on(
    'mail.gmail',
    async () => {
      const { emailAddress } = await getGmailAddress(context);
      store.change(() => {
        store.setValue('mail:address', emailAddress);
      });
      setIntegrationStatus(context, 'mail', 'on', 'Connected');
      jobs.clear('mail.scan');
      jobs.add('mail.scan', { quiet: true }, { key: 'mail.scan' });
    },
    {
      lane: 'mail',
      tries: 3,
      dead: (_job, error) => {
        setIntegrationStatus(context, 'mail', 'error', error);
      },
    },
  );
}

export const importRoutes: FeatureModule = context => {
  importJobs(context);
  lookupRoutes(context);
  receiptRoutes(context);
  mailRoutes(context);
  sizeChartRoutes(context);
};
