import { describe, expect, it } from 'vitest';
import {
  getLookKey,
  getPieces,
  getUpperPiece,
  type Outfit,
} from '../../../../../domain/outfits/outfit.ts';
import { findUsualOccasion } from '../../../../../domain/outfits/usual-style.ts';
import { getUpcomingOutfits } from '../../../../../domain/planning/timeline.ts';
import { createSampleWardrobe } from '../../../../../domain/sample.ts';
import { getWardrobeDay, HOUR } from '../../../../../domain/time.ts';
import type { Item, Occasion, Outing, State } from '../../../../../domain/types.ts';
import { onDay, TUESDAY, WEDNESDAY } from '../../../../../tests/fixtures/clock.ts';
import { SAMPLE } from '../../../../../tests/fixtures/sample-clothes.ts';
import { aState, someSettings } from '../../../../../tests/fixtures/state.ts';
import { aPlan } from '../../../../../tests/fixtures/wardrobe.ts';
import { getStage } from '../../../components/stage/stage.ts';
import { findLoadMates } from '../../laundry/loads.ts';
import { findHomeOutfit } from '../home-outfit.ts';
import { explainNothing } from '../no-outfit-message.ts';
import { findKeptForPlans, getSuggestion } from '../suggestion.ts';
import { startSession } from '../suggestion-session.ts';

type SessionChoices = Partial<ReturnType<typeof startSession>>;

const TUESDAY_MORNING = onDay(TUESDAY, 8);

function sampleState(details: Partial<State> = {}, now = TUESDAY_MORNING): State {
  const { settings, ...clothesAndPlans } = createSampleWardrobe(now);
  return aState({ now, ...clothesAndPlans, settings: someSettings(settings), ...details });
}

const sampleItems = createSampleWardrobe(TUESDAY_MORNING).items;
const [lisbon] = createSampleWardrobe(TUESDAY_MORNING).trips;

const onlyItems = (...ids: string[]) => sampleItems.filter(item => ids.includes(item.id));
const itemsWithout = (...ids: string[]) => sampleItems.filter(item => !ids.includes(item.id));

const itemsWithStatus = (status: Item['status'], ids: string[]) =>
  sampleItems.map((item): Item => (ids.includes(item.id) ? { ...item, status } : item));

const getIds = (items: Item[]) => items.map(item => item.id);

const getSession = (state: State, choices: SessionChoices = {}) => ({
  ...startSession(getWardrobeDay(state.now)),
  ...choices,
});

const suggestFor = (state: State, choices: SessionChoices = {}) =>
  getSuggestion(state, getUpcomingOutfits(state), getSession(state, choices));

const pinned = (outfit: Outfit, temp: number): SessionChoices['pin'] => ({
  o: Object.fromEntries(Object.entries(outfit).map(([part, item]) => [part, item.id])),
  temp,
  rain: false,
  occ: 'casual',
});

describe('the suggestion for today', () => {
  it('is something that is ready, never from the basket', () => {
    const { outfit } = suggestFor(sampleState());

    expect(outfit).toBeTruthy();
    expect(getPieces(outfit!).every(piece => piece.status === 'ready')).toBe(true);
  });

  it('is the plan of today when it starts soon', () => {
    const state = sampleState({ plans: [aPlan({ id: 'meeting', at: onDay(TUESDAY, 10) })] });

    expect(suggestFor(state).planned?.plan.id).toBe('meeting');
  });

  it('is the chosen style instead of the plan', () => {
    const state = sampleState({ plans: [aPlan({ id: 'meeting', at: onDay(TUESDAY, 10) })] });

    expect(suggestFor(state, { occ: 'sporty' }).planned).toBeNull();
  });

  it('keeps a chosen piece through other suggestions, and a left out slot empty', () => {
    const { ready } = suggestFor(sampleState(), {
      lock: { bottom: SAMPLE.indigoJeans, outer: null },
    });

    expect(ready.length).toBeGreaterThan(1);

    for (const { o: outfit } of ready) {
      expect(outfit.bottom?.id).toBe(SAMPLE.indigoJeans);
      expect(outfit.outer).toBeUndefined();
    }
  });

  it('does not repeat a look already seen', () => {
    const state = sampleState();
    const firstLook = getLookKey(suggestFor(state).outfit!);

    const next = suggestFor(state, { seen: [firstLook] });

    expect(getLookKey(next.outfit!)).not.toBe(firstLook);
  });
});

describe('pieces kept back for a plan in the next days', () => {
  const clothesWithOneShirt = onlyItems(
    SAMPLE.navyJumper,
    SAMPLE.blueShirt,
    SAMPLE.indigoJeans,
    SAMPLE.chelseaBoots,
    SAMPLE.overcoat,
  );

  it('are not suggested', () => {
    const state = sampleState();
    const stored = findKeptForPlans(state, getUpcomingOutfits(state), state.now);

    const { ready } = suggestFor(state);

    for (const id of ready.flatMap(({ ids }) => ids)) {
      expect(stored.has(id)).toBe(false);
    }
  });

  it('are suggested when nothing else is ready, with the plan they were for', () => {
    const { outfit, kept: stored } = suggestFor(
      sampleState({ items: clothesWithOneShirt, trips: [] }),
    );

    expect(outfit?.bottom?.id).toBe(SAMPLE.indigoJeans);
    expect(stored.get(outfit!.top!.id)?.title).toBe('Office day');
  });

  it('do not include trousers, which can be worn again', () => {
    const { kept: stored } = suggestFor(sampleState({ items: clothesWithOneShirt, trips: [] }));

    expect(stored.has(SAMPLE.indigoJeans)).toBe(false);
  });
});

describe('going out again', () => {
  const beforeGoingOut = sampleState();
  const { outfit: worn, context } = suggestFor(beforeGoingOut);

  const outside: State = {
    ...beforeGoingOut,
    wearing: { ids: getIds(getPieces(worn!)), since: beforeGoingOut.now, occ: 'casual' },
  };

  it('does not start with what is on', () => {
    expect(getLookKey(suggestFor(outside).outfit!)).not.toBe(getLookKey(worn!));
  });

  it('does not start with what is on when that is still on the screen', () => {
    const pin = pinned(worn!, context.temp);

    expect(getLookKey(suggestFor(outside, { pin }).outfit!)).not.toBe(getLookKey(worn!));
  });
});

describe('the outfit on the screen', () => {
  const state = sampleState();
  const { ready, context } = suggestFor(state);
  const onScreen = ready[1].o;
  const pin = pinned(onScreen, context.temp);

  it('stays through a refresh', () => {
    const aMinuteLater = { ...state, now: state.now + 60_000 };

    expect(getLookKey(suggestFor(aMinuteLater, { pin }).outfit!)).toBe(getLookKey(onScreen));
  });

  it('is dropped once a piece of it goes in the wash', () => {
    const topId = getUpperPiece(onScreen)!.id;
    const topInBasket = { ...state, items: itemsWithStatus('basket', [topId]) };

    expect(getUpperPiece(suggestFor(topInBasket, { pin }).outfit!)?.id).not.toBe(topId);
  });
});

describe('the suggestion on a trip', () => {
  it('comes out of the suitcase', () => {
    const packed: string[] = [
      SAMPLE.blueShirt,
      SAMPLE.navyJumper,
      SAMPLE.indigoJeans,
      SAMPLE.chelseaBoots,
    ];

    const state = sampleState({
      items: itemsWithStatus('packed', packed),
      trips: [{ ...lisbon, from: onDay(TUESDAY, 6), state: 'away', packed }],
    });

    const { trip, outfit } = suggestFor(state);

    expect(trip?.place).toBe('Lisbon');
    expect(outfit).toBeTruthy();
    expect(getIds(getPieces(outfit!)).every(id => packed.includes(id))).toBe(true);
  });

  describe('on a trip', () => {
    const packed = [
      SAMPLE.overcoat,
      SAMPLE.whiteShirt,
      SAMPLE.blackTee,
      SAMPLE.indigoJeans,
      SAMPLE.chelseaBoots,
    ];

    const forToday = [SAMPLE.blackTee, SAMPLE.indigoJeans, SAMPLE.chelseaBoots];

    const leftOn = (day: number) =>
      sampleState({
        items: itemsWithStatus('packed', packed),
        trips: [
          {
            ...lisbon,
            from: onDay(day, 11),
            acts: ['smartcasual', 'street', 'casual'],
            state: 'away',
            packed,
            swaps: { 1: forToday },
          },
        ],
      });

    const openStage = (state: State) =>
      getStage(state, { ...suggestFor(state), session: getSession(state) });

    it('opens with the style and the outfit the trip has for today', () => {
      const state = leftOn(TUESDAY - 1);

      expect(openStage(state)).toMatchObject({ tab: 'out', chosen: { key: 'street' } });
      expect(getIds(getPieces(suggestFor(state).outfit!)).sort()).toEqual([...forToday].sort());
    });

    it('stays at home until the day of the trip', () => {
      expect(openStage(leftOn(WEDNESDAY)).tab).toBe('home');
    });

    it('is at home again when nobody finished the trip', () => {
      const state = leftOn(TUESDAY - 10);

      expect(suggestFor(state).trip).toBeNull();
      expect(openStage(state).tab).toBe('home');
    });
  });
});

describe('the usual style', () => {
  const wornOn = (style: Occasion, days: number[]) =>
    days.map((day, index) => ({ id: `${style}${index}`, at: onDay(day, 8), ids: [], occ: style }));

  it('is that of the same weekday, when it was worn twice', () => {
    expect(findUsualOccasion(wornOn('smartcasual', [-7, -14]), TUESDAY_MORNING)).toBe(
      'smartcasual',
    );
  });

  it('is the one worn most when the weekday says nothing', () => {
    const log = [...wornOn('smartcasual', [-7]), ...wornOn('street', [-1, -2, -8])];

    expect(findUsualOccasion(log, TUESDAY_MORNING)).toBe('street');
  });

  it('follows what was worn lately', () => {
    const log = [...wornOn('smart', [-1, -2, -3]), ...wornOn('casual', [-29, -30, -31, -32])];

    expect(findUsualOccasion(log, TUESDAY_MORNING)).toBe('smart');
  });

  it('is still that of the evening before at one in the morning', () => {
    const log = [
      { id: 'monday', at: onDay(-1, 20), ids: [], occ: 'smart' as const },
      { id: 'late-monday', at: onDay(-7, 1), ids: [], occ: 'smart' as const },
      ...wornOn('casual', [-7, -14, -2, -3, -4]),
    ];

    expect(findUsualOccasion(log, onDay(0, 1))).toBe('smart');
  });

  it('is casual when nothing was worn', () => {
    expect(findUsualOccasion([], TUESDAY_MORNING)).toBe('casual');
  });
});

describe('the reason why there is no outfit', () => {
  const sayTime = (time: number) => new Date(time).toISOString();
  const reasonFor = (state: State, choices: SessionChoices = {}) =>
    explainNothing(state, suggestFor(state, choices), sayTime);

  it('sends somebody with an empty wardrobe to add clothes', () => {
    expect(reasonFor(sampleState({ items: [] })).link?.[0]).toBe('#add');
  });

  it('says when there are no shoes', () => {
    const items = itemsWithout(SAMPLE.trainers, SAMPLE.chelseaBoots, SAMPLE.loafers);

    expect(reasonFor(sampleState({ items, plans: [] })).title).toBe('No shoes yet');
  });

  it('offers a wash and says until when, when all trousers are in the basket', () => {
    const allTrousers = [SAMPLE.indigoJeans, SAMPLE.blackJeans, SAMPLE.chinos, SAMPLE.woolTrousers];

    const state = sampleState({
      items: itemsWithStatus('basket', allTrousers),
      plans: [],
      trips: [],
    });

    const { title, toWash } = reasonFor(state);

    expect(suggestFor(state).outfit).toBeNull();
    const cleanAgain = title.match(/^Nothing clean until (.+)$/);
    expect(cleanAgain).toBeTruthy();
    expect(Date.parse(cleanAgain![1])).toBeGreaterThan(state.now + 10 * HOUR);
    expect(toWash!.length).toBeGreaterThan(0);
    expect(toWash!.every(item => item.status === 'basket')).toBe(true);
  });

  it('names the pieces that are lacking when nothing is dressy enough', () => {
    const items = onlyItems(
      SAMPLE.whiteTee,
      SAMPLE.blackTee,
      SAMPLE.indigoJeans,
      SAMPLE.trainers,
    ).map(item => ({ ...item, f: 1.8 }));

    expect(reasonFor(sampleState({ items, plans: [] }), { occ: 'smart' }).title).toBe(
      'No top or bottoms or shoes for smart',
    );
  });

  describe('on a trip', () => {
    const awayWith = (packed: string[]) =>
      sampleState({
        items: itemsWithStatus('basket', [SAMPLE.whiteShirt]),
        trips: [{ ...lisbon, from: onDay(TUESDAY, 6), state: 'away', packed }],
        plans: [
          aPlan({
            title: 'Gallery opening',
            at: onDay(WEDNESDAY, 19),
            ids: [SAMPLE.overcoat, SAMPLE.whiteShirt, SAMPLE.woolTrousers, SAMPLE.loafers],
          }),
        ],
      });

    it('says when nothing is packed', () => {
      const state = awayWith([]);

      expect(reasonFor(state).title).toBe('Nothing packed');
    });
  });
});

describe('washing for plans', () => {
  it.each([
    {
      load: 'light',
      piece: SAMPLE.whiteShirt,
      others: [SAMPLE.cottonPyjamas, SAMPLE.loungeTee],
    },
    {
      load: 'dark',
      piece: SAMPLE.blackTee,
      others: [SAMPLE.blackJeans, SAMPLE.trainingTee, SAMPLE.oldHoodie],
    },
  ])('puts only the same load together: $load', ({ piece, others }) => {
    expect(getIds(findLoadMates(sampleItems, onlyItems(piece)))).toEqual(others);
  });
});

describe('at home', () => {
  it('shows the usual home clothes when nothing is on', () => {
    const { on, items } = findHomeOutfit(sampleState());

    expect(on).toBeUndefined();
    expect(getIds(items)).toEqual([SAMPLE.sweatpants, SAMPLE.oldTee]);
  });

  it('shows what is on first, and then the rest of the home clothes', () => {
    const state = sampleState({
      day: [
        {
          id: 'at home',
          at: TUESDAY_MORNING - HOUR,
          occ: 'casual',
          ids: [SAMPLE.oldTee, SAMPLE.whiteTee],
          did: {},
          home: true,
        },
      ],
    });

    const { on, items } = findHomeOutfit(state);

    expect(on!.id).toBe('at home');
    expect(getIds(items)).toEqual([SAMPLE.oldTee, SAMPLE.whiteTee, SAMPLE.sweatpants]);
  });
});

describe('home or going out', () => {
  const stageOf = (state: State, choices: SessionChoices = {}, outing?: Outing) =>
    getStage(state, { ...suggestFor(state, choices), session: getSession(state, choices) }, outing);

  describe('at noon, at home', () => {
    const NOON = onDay(TUESDAY, 12);
    const DINNER = aPlan({ id: 'dinner', title: 'Dinner at Kiln', at: onDay(TUESDAY, 19) });

    const state = sampleState(
      {
        plans: [
          aPlan({ id: 'breakfast', occ: 'casual', at: onDay(TUESDAY, 5) }),
          DINNER,
          aPlan({ id: 'drinks', at: onDay(TUESDAY, 22) }),
          aPlan({ id: 'office', at: onDay(WEDNESDAY, 9) }),
        ],
      },
      NOON,
    );

    it('is home until going out is picked', () => {
      expect(stageOf(state)).toMatchObject({ tab: 'home', currentTab: 'home', isWorn: false });
    });

    it('offers what is planned today and still to come, and the styles', () => {
      const { plans, styles } = stageOf(state);

      expect(plans.map(({ label }) => label)).toEqual(['Dinner at Kiln, 19:00', 'Dinner, 22:00']);

      expect(styles.map(({ key }) => key)).toEqual([
        'casual',
        'street',
        'smartcasual',
        'smart',
        'sporty',
      ]);
    });

    it('starts with the first plan of today, hours before it', () => {
      expect(stageOf(state, { tab: 'out' }).chosen.key).toBe('plan:dinner');
      expect(suggestFor(state, { tab: 'out' }).outfit!.shoes).toBeTruthy();
    });

    it('starts with the style worn most when nothing is planned', () => {
      const log = [-1, -2, -3].map(day => ({
        id: `worn${day}`,
        at: onDay(day, 8),
        ids: [],
        occ: 'street' as const,
      }));

      expect(stageOf({ ...state, plans: [], log }, { tab: 'out' }).chosen.key).toBe('street');
    });

    it('starts casual when nothing was ever worn', () => {
      const blank = { ...state, plans: [], log: [] };

      expect(stageOf(blank, { tab: 'out' }).chosen.key).toBe('casual');
    });

    it('shows a style or a plan that is picked', () => {
      expect(stageOf(state, { tab: 'out', occ: 'smart' }).chosen.key).toBe('smart');
      expect(stageOf(state, { tab: 'out', planId: 'drinks' }).chosen.key).toBe('plan:drinks');
    });

    it('does not keep an outfit of before for a plan that was added', () => {
      const unplanned = { ...state, plans: [] };
      const { ready, context } = suggestFor(unplanned);
      const pin = pinned(ready[1].o, context.temp);
      const planned = { ...unplanned, plans: [{ ...DINNER, occ: 'smart' as const }] };

      const { outfit } = suggestFor(planned, { tab: 'out', pin });

      expect(getLookKey(outfit!)).toBe(getLookKey(suggestFor(planned, { tab: 'out' }).outfit!));
    });
  });

  describe('in the evening, outside', () => {
    const outing: Outing = {
      id: 'outing',
      at: onDay(TUESDAY, 18),
      occ: 'smartcasual',
      ids: [SAMPLE.whiteTee, SAMPLE.indigoJeans],
      did: {},
    };

    const outsideIn = (worn: Outing) =>
      sampleState(
        {
          plans: [aPlan({ id: 'dinner', at: onDay(TUESDAY, 18) })],
          day: [worn],
          wearing: { ids: worn.ids, since: worn.at, occ: worn.occ },
        },
        onDay(TUESDAY, 19),
      );

    it('shows the outfit that is on first', () => {
      expect(stageOf(outsideIn(outing), {}, outing)).toMatchObject({
        tab: 'out',
        currentTab: 'out',
        isWorn: true,
        chosen: { key: 'smartcasual' },
      });
    });

    it('has home a tap away', () => {
      expect(stageOf(outsideIn(outing), { tab: 'home' }, outing)).toMatchObject({
        tab: 'home',
        currentTab: 'out',
        isWorn: false,
      });
    });

    it('suggests something else when another style is picked', () => {
      const stage = stageOf(outsideIn(outing), { tab: 'out', occ: 'sporty' }, outing);

      expect(stage).toMatchObject({ isWorn: false, chosen: { key: 'sporty' } });
    });

    it('names the plan the outfit was for, and has it once', () => {
      const forDinner: Outing = { ...outing, planId: 'dinner' };
      const { plans, chosen, isWorn } = stageOf(outsideIn(forDinner), {}, forDinner);

      expect(plans).toHaveLength(1);
      expect(chosen.key).toBe('plan:dinner');
      expect(isWorn).toBe(true);
    });
  });
});
