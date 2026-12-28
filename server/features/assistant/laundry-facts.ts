// The laundry and the machines in the words the assistant works with.

import { getLocation } from '../../../domain/laundry/availability.ts';
import {
  formatMinutes,
  formatSetting,
  formatTemperature,
  getDryingSteps,
} from '../../../domain/laundry/wash-words.ts';
import { sortIntoWashes, type Wash } from '../../../domain/laundry/washes.ts';
import { getWashTasks } from '../../../domain/planning/wash-tasks.ts';
import { formatClock } from '../../../domain/time.ts';
import type { Item, Machine, Programme, State } from '../../../domain/types.ts';
import type { MachineKind } from '../laundry/machine.ts';
import { formatShortDate } from './turn.ts';

const nameWithId = (item: Item) => ({ id: item.id, name: item.name.slice(0, 60) });
const moment = (time: number) => `${formatShortDate(time)} ${formatClock(time)}`;

const describeLoad = (load: Wash) => ({
  name: load.name,
  garments: load.items.map(nameWithId),
  select_on_the_machine: formatSetting(load),
  weighs_kg: Math.round(load.kg * 10) / 10,
  ...(load.because && { temperature_set_by_the_label_of: load.because.name.slice(0, 60) }),
  ...(load.detergent && { detergent: load.detergent }),
  ...(load.tips.length && { watch_out: load.tips.map(tip => tip.text) }),
  ...(load.none && { not_safe_on_this_machine: load.none }),
  ...(load.check && { a_figure_of_the_programme_is_not_certain: true }),
  ...(load.blind.length && { no_label_or_fabric_known: load.blind.map(nameWithId) }),
  afterwards: getDryingSteps(load),
});

/** What is in the machine or drying, one line for each load. */
export function describeRunningLoads(state: State) {
  const isBusy = (item: Item) =>
    ['washing', 'drying'].includes(getLocation(item, state.now, state.settings).k);
  const loads = Map.groupBy(state.items.filter(isBusy), item => item.load ?? item.id);
  return [...loads.values()].map(items => {
    const place = getLocation(items[0], state.now, state.settings);
    return {
      now: place.k,
      until: place.until ? moment(place.until) : undefined,
      garments: items.map(nameWithId),
    };
  });
}

/** What has to be washed for something coming up, earliest first. */
export const describeWashDeadlines = (state: State) =>
  getWashTasks(state).map(task => ({
    for: task.title.slice(0, 80),
    on: moment(task.at),
    wash_by: moment(task.by),
    garments: task.items.map(nameWithId),
  }));

export const describeLaundry = (state: State) => ({
  loads_waiting: sortIntoWashes(
    state.items.filter(item => item.status === 'basket'),
    state.machine,
    state.settings,
  ).map(describeLoad),
  running: describeRunningLoads(state),
  has_to_be_washed: describeWashDeadlines(state),
});

const describeProgramme = (programme: Programme) => ({
  name: programme.name,
  use: programme.use,
  for: programme.fabrics,
  temperatures: programme.temps.map(formatTemperature),
  ...(programme.spin !== undefined && { up_to_rpm: programme.spin }),
  ...(programme.kg && { up_to_kg: programme.kg }),
  ...(programme.minutes && { takes: formatMinutes(programme.minutes) }),
  ...(programme.softener === false && { no_softener: true }),
  ...(programme.about && { about: programme.about.slice(0, 200) }),
  ...(programme.page && { manual_page: programme.page }),
  ...(programme.unsure.length && { not_certain: programme.unsure }),
});

const describeOne = (machine: Machine) => ({
  name: `${machine.brand} ${machine.model}`.slice(0, 120),
  ...(machine.sample && { only_an_example: true }),
  ...(machine.kg && { holds_kg: machine.kg }),
  ...(machine.dryKg && { dries_kg: machine.dryKg }),
  spin_speeds: machine.spins,
  drawer: machine.drawer,
  programmes: machine.programmes.map(describeProgramme),
  warnings: machine.notes,
  manual: machine.manual?.file ? 'on file, ask it with machine_manual' : 'not on file',
});

/** One line for what was not read yet, everything about the machine otherwise. */
export function describeMachine(state: State, which: MachineKind = 'machine') {
  const machine = state[which];
  if (!machine) {
    return { error: 'None is set up. They choose the model on the Laundry page.' };
  }
  if (machine.state === 'working') {
    return { name: `${machine.brand} ${machine.model}`, now: 'its manual is being read' };
  }
  if (machine.models?.length) {
    return {
      name: `${machine.brand} ${machine.model}`,
      not_certain_which: 'This is a series. The number is on a sticker inside the door.',
      models: machine.models,
    };
  }
  return describeOne(machine);
}
