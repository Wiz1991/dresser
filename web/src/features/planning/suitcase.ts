import { capitalise } from '../../../../domain/clothes/names.ts';
import { sortIntoWashes, type Wash } from '../../../../domain/laundry/washes.ts';
import { formatBasic } from '../../../../domain/planning/basics.ts';
import { getAvailabilityAt } from '../../../../domain/planning/timeline.ts';
import { canBePacked } from '../../../../domain/planning/trip-rules.ts';
import { planTripOutfits } from '../../../../domain/planning/trips.ts';
import type { Item, State, Trip } from '../../../../domain/types.ts';

export interface Basic {
  what: string;
  name: string;
  n: number;
}

export interface Suitcase {
  packing: ReturnType<typeof planTripOutfits>;
  items: Item[];
  basics: Basic[];
  addedIds: Set<string>;
  tickedIds: Set<string>;
  absentIds: Set<string>;
  tickedCount: number;
  totalCount: number;
  notReady: Item[];
  loads: { wash: Wash; by: number }[];
}

export const getTripStage = (trip: Trip) => trip.state ?? 'planned';

export const getBasicId = (what: string) => 'basic:' + what;

function listLoads(state: State, packing: Suitcase['packing']) {
  const deadlines = new Map(packing.wash.map(need => [need.i.id, need.by]));
  const items = packing.wash.map(need => need.i);

  return sortIntoWashes(items, state.machine, state.settings)
    .map(wash => ({ wash, by: Math.min(...wash.items.map(item => deadlines.get(item.id)!)) }))
    .sort((one, other) => one.by - other.by);
}

export function getSuitcase(state: State, trip: Trip): Suitcase {
  const packing = planTripOutfits(state, trip);
  const getAvailability = getAvailabilityAt(state, trip.from, trip.id);
  const listedIds = new Set(packing.list.map(item => item.id));
  const tickedIds = new Set(trip.packed);
  const added = trip.packed
    .filter(id => !listedIds.has(id))
    .flatMap(id => state.items.filter(item => item.id === id));
  const items = [...packing.list, ...added];

  const basics = [
    ...packing.basics.map(basic => ({ ...basic, name: capitalise(formatBasic(basic)) })),
    { what: 'Toiletries', name: 'Toiletries', n: 1 },
  ];

  const isPlanned = getTripStage(trip) === 'planned';
  const absent = isPlanned
    ? items.filter(item => !canBePacked(item, state.now, state.settings))
    : [];
  const absentIds = new Set(absent.map(item => item.id));
  const isPacked = (item: Item) => tickedIds.has(item.id) && !absentIds.has(item.id);
  const isMissing = (item: Item) => !isPacked(item) && getAvailability(item).k === 'no';

  return {
    packing,
    items,
    basics,
    addedIds: new Set(added.map(item => item.id)),
    tickedIds,
    absentIds,
    tickedCount:
      items.filter(isPacked).length +
      basics.filter(basic => tickedIds.has(getBasicId(basic.what))).length,
    totalCount: items.length + basics.length,
    notReady: isPlanned ? packing.list.filter(isMissing) : [],
    loads: isPlanned ? listLoads(state, packing) : [],
  };
}
