import { type Route, readRoute } from '../lib/route.ts';

export type TurnKind = 'push' | 'pop' | 'fade';

const TABS = ['today', 'wardrobe', 'laundry', 'plan'];
const MACHINE_PAGES = ['settings', 'machine', 'dryer'];
const ABOUT_PAGES = ['size', 'style', 'photos'];

const PARENTS: Record<string, string> = {
  item: 'wardrobe',
  make: 'wardrobe',
  add: 'wardrobe',
  trip: 'plan',
  laundry: 'laundry',
  you: 'today',
};

const ALONE = ['wall', 'welcome', 'tablet'];

function countDepth({ name, id, part }: Route) {
  switch (name) {
    case 'laundry':
      return MACHINE_PAGES.includes(id) ? 1 : 0;
    case 'you':
      return ABOUT_PAGES.includes(id) ? 2 : 1;
    case 'add':
      return id ? 2 : 1;
    case 'item':
      return part === 'edit' ? 2 : 1;
    default:
      return TABS.includes(name) ? 0 : 1;
  }
}

const isSameAddress = (one: Route, other: Route) =>
  one.name === other.name && one.id === other.id && one.part === other.part;

interface PageChange {
  from: string;
  to: string;
  before?: string;
  isWide: boolean;
}

function staysInPlace(old: Route, next: Route, isWide: boolean) {
  if (isSameAddress(old, next) || [old.name, next.name].some(name => ALONE.includes(name))) {
    return true;
  }
  if (old.name !== next.name) {
    return false;
  }

  const isSettings = next.name === 'you' && countDepth(next) === 1;
  const isSameThing = countDepth(next) === 0 || isSettings || (isWide && old.id === next.id);
  const isBesideList = isWide && ['you', 'add'].includes(next.name);
  return isBesideList || (isSameThing && countDepth(old) === countDepth(next));
}

export function chooseTurn({ from, to, before, isWide }: PageChange): TurnKind | undefined {
  const [old, next] = [readRoute(from), readRoute(to)];
  if (staysInPlace(old, next, isWide)) {
    return undefined;
  }

  const [oldDepth, depth] = [countDepth(old), countDepth(next)];
  const areTabs = oldDepth === 0 && depth === 0;
  if (isWide || areTabs) {
    return 'fade';
  }

  const isBack = before !== undefined && isSameAddress(readRoute(before), next);

  if (depth >= oldDepth) {
    return isBack && depth === oldDepth ? 'pop' : 'push';
  }

  return isBack || depth > 0 || PARENTS[old.name] === next.name ? 'pop' : 'fade';
}
