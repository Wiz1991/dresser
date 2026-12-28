// The washing machine and the dryer on file, and where their manuals are kept.
import type { Fabric, Machine, Settings } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';

export const FABRICS = [
  'cotton',
  'synthetic',
  'mixed',
  'delicate',
  'wool',
  'silk',
  'denim',
  'dark',
  'shirts',
  'sport',
  'outdoor',
  'down',
  'towels',
  'hand',
] as const satisfies Fabric[];
/** 'machine' washes, and may dry as well. 'dryer' is one that stands beside it. */
export type MachineKind = 'machine' | 'dryer';
export const CALLED: Record<MachineKind, string> = {
  machine: 'washing machine',
  dryer: 'tumble dryer',
};
/** Where the manual is kept, and where one waits that was sent and not read yet. */
export const getManualFile = (context: AppContext, machineKind: MachineKind = 'machine') =>
    context.media.getFileKey(machineKind === 'dryer' ? 'manual-dryer.pdf' : 'manual.pdf'),
  getNewManualFile = (context: AppContext, machineKind: MachineKind = 'machine') =>
    context.media.getFileKey(machineKind === 'dryer' ? 'manual-dryer-new.pdf' : 'manual-new.pdf');
export const getMachine = (context: AppContext, machineKind: MachineKind = 'machine') =>
  context.store.getValue<Machine>(machineKind);
const canDry = (machine?: Machine | null) =>
  !!machine?.programmes.some(programme => programme.use === 'dry');
/** Puts a machine on file, inside a change. When it is the first that dries, an old "no dryer" no longer holds. */
export function saveMachine(
  context: AppContext,
  machineKind: MachineKind,
  machine: Machine | null,
) {
  const dried = canDry(getMachine(context, machineKind));
  context.store.setValue(machineKind, machine);
  if (
    !dried &&
    canDry(machine) &&
    context.store.getValue<Partial<Settings>>('settings')?.dryer === false
  ) {
    context.store.setSettings({ dryer: undefined });
  }
}
/** Changes what is on file. Does nothing when the machine was taken away meanwhile. */
export function updateMachine(context: AppContext, machineKind: MachineKind, p: Partial<Machine>) {
  const machine = getMachine(context, machineKind);
  if (machine) {
    context.store.change(() => saveMachine(context, machineKind, { ...machine, ...p }));
  }
}
