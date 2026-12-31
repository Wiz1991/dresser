import { AsyncResource } from 'node:async_hooks';
import { type ChildProcess, fork } from 'node:child_process';
import { AppError } from '@komoda/domain/app-error.ts';
import { getDeviceZone, getZoneAt } from '@komoda/domain/time.ts';
import { findCurrentUserId } from '../current-user.ts';

type Orders = typeof import('../features/imports/orders.ts');
type OrderModel = typeof import('../features/imports/order-model.ts');
type Product = typeof import('../features/imports/product/parse-product.ts');
type SizeChart = typeof import('../features/imports/size-chart.ts');
type PageText = typeof import('../features/imports/product/page-text.ts');
type GuideLinks = typeof import('../features/imports/guide-links.ts');
type ManualLinks = typeof import('../features/laundry/manual-links.ts');
type Calendar = typeof import('../features/planning/calendar-events.ts');

const READERS = {
  order: async (...args: Parameters<Orders['readOrder']>) =>
    (await import('../features/imports/orders.ts')).readOrder(...args),
  letter: async (...args: Parameters<OrderModel['toModelText']>) =>
    (await import('../features/imports/order-model.ts')).toModelText(...args),
  page: async (...args: Parameters<Product['readPage']>) =>
    (await import('../features/imports/product/parse-product.ts')).readPage(...args),
  chart: async (...args: Parameters<SizeChart['readChart']>) =>
    (await import('../features/imports/size-chart.ts')).readChart(...args),
  text: async (...args: Parameters<PageText['getPageText']>) =>
    (await import('../features/imports/product/page-text.ts')).getPageText(...args),
  guides: async (...args: Parameters<GuideLinks['findGuideLinks']>) =>
    (await import('../features/imports/guide-links.ts')).findGuideLinks(...args),
  departments: async (...args: Parameters<GuideLinks['listDepartmentNames']>) =>
    (await import('../features/imports/guide-links.ts')).listDepartmentNames(...args),
  manuals: async (...args: Parameters<ManualLinks['findManualLinks']>) =>
    (await import('../features/laundry/manual-links.ts')).findManualLinks(...args),
  calendar: async (...args: Parameters<Calendar['readCalendar']>) =>
    (await import('../features/planning/calendar-events.ts')).readCalendar(...args),
  pages: async (pdf: Uint8Array): Promise<string[]> => {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const { text } = await extractText(await getDocumentProxy(pdf), { mergePages: false });
    return text.slice(0, 600).map(page => page.slice(0, 20_000));
  },
  cut: async (pdf: Uint8Array, pages: number[]): Promise<Uint8Array> => {
    const { PDFDocument } = await import('@cantoo/pdf-lib');
    const from = await PDFDocument.load(pdf, { password: '' } as object);
    const to = await PDFDocument.create();
    const indexes = pages.map(page => page - 1);

    for (const page of await to.copyPages(from, indexes)) {
      to.addPage(page);
    }

    return to.save();
  },
  pdf: async (pdf: Uint8Array): Promise<string> => {
    const { extractText } = await import('unpdf');
    const { text } = await extractText(pdf, { mergePages: true });
    return text.slice(0, 200_000);
  },
};

type Readers = typeof READERS;

interface Question {
  what: keyof Readers;
  zone?: string;
  args: unknown[];
}

interface Turn {
  person: string;
  take: () => Promise<void>;
}

interface Reply {
  value?: unknown;
  failed?: boolean;
}

const LIMIT = 20_000;
const LIMIT_FOR_MANUALS = 90_000;
const CLOSE_AFTER_IDLE = 60_000;
const MARK = 'dresser:apart';

let reader: ChildProcess | null = null;
let idleTimer: NodeJS.Timeout | undefined;
let isBusy = false;
let turn = 0;
const waiting: Turn[] = [];
const lastTurnOf = new Map<string, number>();

export function runInChildProcess<K extends keyof Readers>(
  what: K,
  ...args: Parameters<Readers[K]>
): Promise<Awaited<ReturnType<Readers[K]>>> {
  const zone = getZoneAt(Date.now());

  const answer = new Promise((resolve, reject) => {
    waiting.push({
      person: findCurrentUserId() ?? '',
      take: AsyncResource.bind(() => ask({ what, zone, args }).then(resolve, reject)),
    });
  });

  void takeTurns();
  return answer as Promise<Awaited<ReturnType<Readers[K]>>>;
}

async function takeTurns() {
  if (isBusy) {
    return;
  }

  isBusy = true;

  while (waiting.length) {
    const next = getNextTurn();
    waiting.splice(waiting.indexOf(next), 1);
    lastTurnOf.set(next.person, ++turn);
    await next.take();
  }

  lastTurnOf.clear();
  isBusy = false;
}

function getNextTurn() {
  const lastTurn = ({ person }: Turn) => lastTurnOf.get(person) ?? 0;
  return waiting.reduce((first, other) => (lastTurn(other) < lastTurn(first) ? other : first));
}

async function ask(question: Question): Promise<unknown> {
  clearTimeout(idleTimer);
  reader ??= startReader();
  const asked = reader;

  return new Promise((resolve, reject) => {
    const refuse = () => reject(new AppError(422, 'unreadable', 'Couldn’t read this.'));

    const stopListening = () => {
      clearTimeout(tooLate);
      asked.off('message', onReply).off('error', giveUp).off('exit', giveUp);
    };

    const giveUp = () => {
      stopListening();
      close(asked);
      refuse();
    };

    const onReply = (reply: Reply) => {
      stopListening();
      idleTimer = setTimeout(() => close(asked), CLOSE_AFTER_IDLE).unref();

      if (reply.failed) {
        refuse();
      } else {
        resolve(reply.value);
      }
    };

    const tooLate = setTimeout(giveUp, limitFor(question.what));
    asked.on('message', onReply).on('error', giveUp).on('exit', giveUp);
    asked.send(question);
  });
}

function limitFor(what: keyof Readers) {
  const isManual = what === 'pages' || what === 'cut';
  return +(process.env.DRESSER_READ_LIMIT ?? '') || (isManual ? LIMIT_FOR_MANUALS : LIMIT);
}

function startReader() {
  const started = fork(import.meta.filename, [MARK], {
    serialization: 'advanced',
    execArgv: [...process.execArgv, '--max-old-space-size=768'],
  });

  started.on('error', () => {}).on('exit', () => close(started));
  started.unref();
  started.channel?.unref();
  return started;
}

function close(old: ChildProcess) {
  if (reader === old) {
    reader = null;
  }

  old.kill('SIGKILL');
}

export async function answer({ what, args }: Question): Promise<Reply> {
  const read = READERS[what] as (...args: unknown[]) => Promise<unknown>;
  const plain = args.map(arg => (Buffer.isBuffer(arg) ? new Uint8Array(arg) : arg));

  return read(...plain).then(
    value => ({ value }),
    () => ({ failed: true }),
  );
}

if (process.argv[2] === MARK) {
  const zoneOfServer = getDeviceZone();

  process.on('message', async (question: Question) => {
    process.env.TZ = question.zone ?? zoneOfServer;
    process.send!(await answer(question));
  });
} else {
  process.on('exit', () => reader?.kill('SIGKILL'));
}
