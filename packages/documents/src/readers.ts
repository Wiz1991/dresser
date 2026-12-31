import { AppError } from '@komoda/domain/app-error.ts';

type Orders = typeof import('./orders/orders.ts');
type OrderEmail = typeof import('./orders/order-email.ts');
type Product = typeof import('./product-pages/parse-product.ts');
type SizeChart = typeof import('./size-charts/read-chart.ts');
type PageText = typeof import('./product-pages/page-text.ts');
type GuideLinks = typeof import('./size-charts/guide-links.ts');
type ManualLinks = typeof import('./manual-links.ts');
type Calendar = typeof import('./calendar-events.ts');
type Pdf = typeof import('./pdf.ts');

const READERS = {
  order: async (...args: Parameters<Orders['readOrder']>) =>
    (await import('./orders/orders.ts')).readOrder(...args),
  letter: async (...args: Parameters<OrderEmail['toModelText']>) =>
    (await import('./orders/order-email.ts')).toModelText(...args),
  page: async (...args: Parameters<Product['readPage']>) =>
    (await import('./product-pages/parse-product.ts')).readPage(...args),
  chart: async (...args: Parameters<SizeChart['readChart']>) =>
    (await import('./size-charts/read-chart.ts')).readChart(...args),
  text: async (...args: Parameters<PageText['getPageText']>) =>
    (await import('./product-pages/page-text.ts')).getPageText(...args),
  guides: async (...args: Parameters<GuideLinks['findGuideLinks']>) =>
    (await import('./size-charts/guide-links.ts')).findGuideLinks(...args),
  departments: async (...args: Parameters<GuideLinks['listDepartmentNames']>) =>
    (await import('./size-charts/guide-links.ts')).listDepartmentNames(...args),
  manuals: async (...args: Parameters<ManualLinks['findManualLinks']>) =>
    (await import('./manual-links.ts')).findManualLinks(...args),
  calendar: async (...args: Parameters<Calendar['readCalendar']>) =>
    (await import('./calendar-events.ts')).readCalendar(...args),
  pages: async (...args: Parameters<Pdf['readPages']>) =>
    (await import('./pdf.ts')).readPages(...args),
  cut: async (...args: Parameters<Pdf['keepPages']>) =>
    (await import('./pdf.ts')).keepPages(...args),
  pdf: async (...args: Parameters<Pdf['readText']>) => (await import('./pdf.ts')).readText(...args),
};

export type Readers = typeof READERS;

export interface Question {
  what: keyof Readers;
  zone?: string;
  args: unknown[];
}

export async function read({ what, zone, args }: Question): Promise<unknown> {
  const reader = READERS[what] as (...args: unknown[]) => Promise<unknown>;

  try {
    checkNesting(args);
    return await (what === 'calendar' ? reader(...args, zone) : reader(...args));
  } catch {
    throw new AppError(422, 'unreadable', 'Couldn’t read this.');
  }
}

const TAG = /<(\/?)([a-z][a-z\d]*)/gi;
const NEVER_CLOSED =
  /^(?:area|base|br|col|embed|hr|img|input|li|link|meta|option|p|source|track|wbr)$/i;
const MOST_OPEN_TAGS = 3000;

const isEmail = (arg: unknown): arg is { html: unknown } =>
  typeof arg === 'object' && arg !== null && 'html' in arg;

function checkNesting(args: unknown[]) {
  const texts = args.flatMap(arg => (isEmail(arg) ? arg.html : arg));

  for (const text of texts) {
    if (typeof text === 'string' && isNestedTooDeep(text)) {
      throw new Error('Too many tags inside each other');
    }
  }
}

function isNestedTooDeep(html: string) {
  let open = 0;

  for (const [, isEnd, name] of html.matchAll(TAG)) {
    if (!NEVER_CLOSED.test(name)) {
      open = Math.max(0, open + (isEnd ? -1 : 1));
    }
    if (open > MOST_OPEN_TAGS) {
      return true;
    }
  }

  return false;
}
