import type { CareRule, Item } from '../types.ts';

export const CARE_RULES = {
  'inside-out': 'Wash inside out',
  'like-colours': 'Wash with like colours',
  alone: 'Wash separately',
  'dye-runs': 'Colour may rub off',
  fasten: 'Close fasteners first',
  'wash-bag': 'Wash in a mesh bag',
  'no-softener': 'No fabric softener',
  'dry-flat': 'Dry flat',
  'line-dry': 'Hang to dry',
  'dry-inside-out': 'Dry inside out',
  shade: 'Dry away from sunlight',
  reshape: 'Reshape while damp',
} satisfies Record<string, string>;

export const CARE_RULE_NAMES = Object.keys(CARE_RULES) as [CareRule, ...CareRule[]];

export const hasRule = (item: Pick<Item, 'careRules'>, rule: CareRule) =>
  !!item.careRules?.includes(rule);

export const labelWarnsOfDye = (item: Pick<Item, 'careRules'>) =>
  hasRule(item, 'dye-runs') || hasRule(item, 'like-colours') || hasRule(item, 'alone');

export const mustWashAlone = (item: Pick<Item, 'careRules'>) =>
  hasRule(item, 'alone') && !hasRule(item, 'like-colours');
