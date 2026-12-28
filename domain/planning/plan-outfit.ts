// The outfit for one plan, after everything that comes before it.
import { getSlot } from '../clothes/kinds.ts';
import { type Availability, checkAvailability } from '../laundry/availability.ts';
import { buildOutfits } from '../outfits/build-outfits.ts';
import type { OutfitContext } from '../outfits/context.ts';
import {
  createOutfitFromIds,
  getOutfitIds,
  getPieces,
  getUpperPiece,
  type Outfit,
  type Scored,
} from '../outfits/outfit.ts';
import {
  GAIN_FROM_NOTHING,
  type OutfitSuggestion,
  suggestOutfit,
} from '../outfits/suggest-outfit.ts';
import { DAY, getDayEnd } from '../time.ts';
import type { Item, Plan } from '../types.ts';
import { getPacking } from './packing.ts';
import {
  countTripsBefore,
  getSoiledItems,
  getTripAt,
  type Planned,
  type Timeline,
  toLaundry,
  type Use,
} from './planned-use.ts';
import { getOutfitContext } from './weather.ts';

/** The same piece on top is not worn twice within this time. */
const REPEATS_AFTER = 6 * DAY;
const CHOICES = 8;

const hasChosen = (plan: Plan) => !!plan.ids?.length;

/** What is known about one plan when its turn comes. */
interface Turn {
  timeline: Timeline;
  plan: Plan;
  context: OutfitContext;
  /** What was seen on somebody shortly before. */
  shownNear: Timeline['shown'];
  /** In the laundry by then, because something before this wears it. */
  spent: Map<string, Use>;
  /** On since earlier the same day. */
  stillOn: Set<string>;
  availOf: (item: Item) => Availability;
}

export function planOutfit(timeline: Timeline, plan: Plan): Planned {
  const { state, uses } = timeline;
  countTripsBefore(timeline, plan.at + 1);
  const away = hasChosen(plan) ? null : getTripAt(state, plan.at);
  if (away) {
    return fromSuitcase(timeline, plan, away);
  }
  const earlier = sameEarlierThatDay(timeline, plan);
  if (earlier) {
    return keptOn(plan, earlier);
  }
  const spent = getSoiledItems(uses, plan.at, plan.id);
  return dressFor({
    timeline,
    plan,
    context: getOutfitContext(state, plan.occ, Math.max(plan.at, state.now), plan),
    shownNear: timeline.shown.filter(one => plan.at - one.plan.at < REPEATS_AFTER),
    spent,
    stillOn: new Set(
      uses.flatMap(use =>
        use.id !== plan.id && use.at < plan.at && use.end > plan.at ? use.ids : [],
      ),
    ),
    availOf: item =>
      checkAvailability(item, plan.at, state.now, state.settings, spent.get(item.id)?.end),
  });
}

function fromSuitcase(
  { state, uses }: Timeline,
  plan: Plan,
  away: NonNullable<Planned['away']>,
): Planned {
  const { trip, day } = away;
  const packing = getPacking(state, trip, getSoiledItems(uses, trip.from, trip.id));
  const { outfit } = packing.days[day];
  return {
    plan,
    answer: { ready: outfit ? [outfit] : [], wash: null, soonest: null, missing: [] },
    pick: outfit,
    reserve: [],
    away,
  };
}

/** Two work things on one day: nobody changes in between. */
const sameEarlierThatDay = ({ planned }: Timeline, plan: Plan) =>
  hasChosen(plan) || plan.skip
    ? undefined
    : planned.findLast(
        other =>
          other.pick &&
          !other.away &&
          other.plan.occ === plan.occ &&
          new Date(other.plan.at).toDateString() === new Date(plan.at).toDateString(),
      );
const keptOn = (plan: Plan, earlier: Planned): Planned => ({
  plan,
  answer: {
    ready: [earlier.pick!],
    wash: earlier.answer.ready.length ? null : earlier.answer.wash,
    soonest: null,
    missing: [],
  },
  pick: earlier.pick,
  reserve: earlier.reserve,
  same: earlier.plan,
});

function dressFor(turn: Turn): Planned {
  const { plan } = turn;
  const found = answerFor(turn);
  const chosen = hasChosen(plan) ? chosenOutfit(turn) : null;
  // the wash suggestion is offered, never assumed, unless nothing clean fits
  const pick =
    chosen ?? found.ready[(plan.skip ?? 0) % found.ready.length] ?? found.wash?.outfit ?? null;
  if (!pick) {
    return { plan, answer: found, pick, reserve: [] };
  }
  const gave = hasChosen(plan) || plan.skip ? undefined : givenAway(turn, pick);
  const clash = wornOut(turn, pick);
  noteUse(turn, pick);
  return {
    plan,
    answer: hasChosen(plan) ? { ...found, wash: washForChosen(turn, pick) } : found,
    pick,
    reserve: toLaundry(getPieces(pick.o)),
    ...(gave && { gave }),
    ...(clash && { clash }),
  };
}

/** Other clothes first than what something before this one wears. */
function answerFor(turn: Turn): OutfitSuggestion {
  const { timeline, context, shownNear, spent, stillOn, availOf: getAvailability } = turn;
  const { items } = timeline.state;
  const unspent = items.filter(item => !spent.has(item.id));
  const unworn = unspent.filter(item => !stillOn.has(item.id));
  const wasShown = (outfit: Outfit) =>
    shownNear.some(({ item }) => item.id === getUpperPiece(outfit)?.id);

  const first = suggestOutfit(unworn, context, {
    n: CHOICES,
    ban: outfit => wasShown(outfit) || timeline.isRefused(outfit),
  });
  if (first.ready.length) {
    return first;
  }
  const second = suggestOutfit(unworn, context, { n: CHOICES, ban: wasShown });
  if (second.ready.length || !(shownNear.length || spent.size || stillOn.size)) {
    return second;
  }
  // a small wardrobe repeats itself, then washes in between, rather than giving up
  let last = suggestOutfit(unspent, context, { n: CHOICES });
  for (const availability of [getAvailability, undefined]) {
    if (!last.ready.length && !last.wash && !second.wash) {
      last = suggestOutfit(items, context, { n: CHOICES, avail: availability });
    }
  }
  return { ...last, wash: second.wash ?? last.wash };
}

function chosenOutfit({ timeline, plan }: Turn): Scored | null {
  const outfit = createOutfitFromIds(plan.ids!, timeline.state.items);
  return getUpperPiece(outfit) ? { score: 0, o: outfit, ids: getOutfitIds(outfit) } : null;
}
/** Something better that an earlier plan got. */
function givenAway(turn: Turn, pick: Scored): Planned['gave'] {
  const { timeline, plan, context, shownNear } = turn;
  const { items, now, settings } = timeline.state;
  for (const { item, plan: earlier } of shownNear) {
    const best = buildOutfits(items, context, {
      n: 1,
      lock: { [getSlot(item)]: item },
      ban: outfit => getUpperPiece(outfit)?.id !== item.id,
      usable: one => checkAvailability(one, plan.at, now, settings).k === 'yes',
    })[0];
    if (best && best.score > pick.score + 0.4) {
      return { item, to: earlier };
    }
  }
}
function wornOut({ spent, availOf: getAvailability }: Turn, pick: Scored): Planned['clash'] {
  const item = getPieces(pick.o).find(one => spent.has(one.id) && getAvailability(one).k === 'no');
  return item && { item, with: spent.get(item.id)! };
}
/** What this plan wears counts for everything after it. */
function noteUse({ timeline, plan }: Turn, pick: Scored) {
  const main = getUpperPiece(pick.o);
  if (main) {
    timeline.shown.push({ item: main, plan });
  }
  if (!timeline.started.has(plan.id)) {
    timeline.uses.push({
      id: plan.id,
      title: plan.title,
      at: plan.at,
      end: getDayEnd(plan.at),
      ids: toLaundry(getPieces(pick.o)),
    });
  }
}
function washForChosen({ availOf: getAvailability }: Turn, pick: Scored): OutfitSuggestion['wash'] {
  const need = getPieces(pick.o)
    .map(item => ({ item, avail: getAvailability(item) }))
    .filter(({ avail: availability }) => availability.k === 'wash');
  return need.length
    ? {
        need: need.map(({ item }) => item),
        by: Math.min(...need.map(({ avail: availability }) => availability.by!)),
        outfit: pick,
        gain: GAIN_FROM_NOTHING,
      }
    : null;
}
