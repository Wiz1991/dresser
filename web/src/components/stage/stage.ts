import { OCCASION_INFO, OCCASIONS } from '../../../../domain/clothes/occasions.ts';
import type { Outing, Plan, State } from '../../../../domain/types.ts';
import { askAgain, type Session } from '../../features/today/suggestion-session.ts';
import type { CurrentSuggestion } from '../../features/today/use-suggestion.ts';
import { formatTimeOfDay } from '../../lib/words.ts';

export type StageTab = 'home' | 'out';

type Suggestion = Pick<
  CurrentSuggestion,
  'session' | 'context' | 'planned' | 'plansToday' | 'tripDay'
>;

export interface StyleChoice {
  key: string;
  label: string;
  change: Pick<Session, 'occ' | 'planId'>;
}

export interface Stage {
  tab: StageTab;
  currentTab: StageTab | null;
  isWorn: boolean;
  plans: StyleChoice[];
  styles: StyleChoice[];
  chosen: StyleChoice;
  currentKey: string | null;
}

const NOTHING_ASKED = { occ: null, planId: null };

const toPlanKey = (planId: string) => `plan:${planId}`;

const toPlanChoice = ({ id, title, at }: Plan): StyleChoice => ({
  key: toPlanKey(id),
  label: `${title}, ${formatTimeOfDay(at)}`,
  change: { occ: null, planId: id },
});

const STYLES = OCCASIONS.map(
  (occasion): StyleChoice => ({
    key: occasion,
    label: OCCASION_INFO[occasion].label,
    change: { occ: occasion, planId: null },
  }),
);

function findCurrentTab({ tripDay }: Suggestion, outing?: Outing): StageTab | null {
  if (outing) {
    return 'out';
  }

  return tripDay ? null : 'home';
}

function findAskedKey({ occ: occasion, planId }: Session) {
  return occasion ?? (planId ? toPlanKey(planId) : null);
}

export function getStage(state: State, suggestion: Suggestion, outing?: Outing): Stage {
  const { session, planned, plansToday, context } = suggestion;
  const wornFor = state.plans.find(({ id }) => id === outing?.planId);
  const wornKey = wornFor ? toPlanKey(wornFor.id) : outing?.occ;
  const suggestedKey = planned ? toPlanKey(planned.plan.id) : context.occ;

  const currentTab = findCurrentTab(suggestion, outing);
  const tab = session.tab ?? currentTab ?? 'out';
  const askedKey = findAskedKey(session);
  const isWorn = tab === 'out' && !!outing && (!askedKey || askedKey === wornKey);

  const others = plansToday.map(({ plan }) => plan).filter(({ id }) => id !== wornFor?.id);
  const plans = (wornFor ? [wornFor, ...others] : others).map(toPlanChoice);
  const chosenKey = isWorn ? wornKey : suggestedKey;

  return {
    tab,
    currentTab,
    isWorn,
    plans,
    styles: STYLES,
    chosen: [...plans, ...STYLES].find(({ key }) => key === chosenKey) ?? STYLES[0],
    currentKey: wornKey ?? null,
  };
}

export function showTab({ tab, currentTab }: Stage, picked: StageTab) {
  const isAlreadyShown = picked === tab && picked !== currentTab;

  if (!isAlreadyShown) {
    askAgain({ ...NOTHING_ASKED, tab: picked === currentTab ? null : picked });
  }
}

export function showStyle({ plans, styles, currentKey }: Stage, key: string) {
  const picked = [...plans, ...styles].find(choice => choice.key === key);

  if (!picked || key === currentKey) {
    askAgain({ ...NOTHING_ASKED, tab: null });
    return;
  }

  askAgain({ ...picked.change, tab: 'out' });
}
