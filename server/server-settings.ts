import { getCurrentUserId, OWNER } from './current-user.ts';

const SWITCHES = ['gmail', 'google-calendar', 'pinterest', 'shared-machines'] as const;
type Switch = (typeof SWITCHES)[number];

const LIMITS = {
  messages: 'PERSON_MESSAGES',
  readings: 'PERSON_READINGS',
  searches: 'PERSON_SEARCHES',
  recordings: 'PERSON_RECORDINGS',
  pictures: 'PERSON_PICTURES',
  storageMb: 'PERSON_STORAGE_MB',
} as const;

export const USES = ['messages', 'readings', 'searches', 'recordings', 'pictures'] as const;
export type Use = (typeof USES)[number];

const read = (name: string) => process.env[name]?.trim() ?? '';

const getSwitchedOff = () =>
  read('SWITCHED_OFF')
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);

export const isSwitchedOff = (name: Switch) => getSwitchedOff().includes(name);

const PERSON_AI = ['', 'monthly', 'trial', 'none'];

export const isTrial = () => read('PERSON_AI') === 'trial';

export function getPersonLimit(limit: keyof typeof LIMITS): number | null {
  if (getCurrentUserId() === OWNER) {
    return null;
  }

  const kind = read('PERSON_AI');
  const isUse = limit !== 'storageMb';
  if (isUse && kind === 'none') {
    return 0;
  }

  const value = read(LIMITS[limit]);
  if (value) {
    return Number(value);
  }

  return isUse && kind === 'trial' ? 0 : null;
}

export function checkServerSettings() {
  const unknown = getSwitchedOff().filter(name => !(SWITCHES as readonly string[]).includes(name));

  if (unknown.length) {
    throw new Error(
      `SWITCHED_OFF does not know ${unknown.join(', ')}. It takes ${SWITCHES.join(', ')}.`,
    );
  }

  if (!PERSON_AI.includes(read('PERSON_AI'))) {
    throw new Error('PERSON_AI must be monthly, trial or none.');
  }

  for (const name of Object.values(LIMITS)) {
    if (!/^\d*$/.test(read(name))) {
      throw new Error(`${name} must be a whole number, or empty for no limit.`);
    }
  }
}
