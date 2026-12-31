import type { LegalPages } from '@komoda/domain/types.ts';
import { getCurrentUserId, OWNER } from './current-user.ts';
import { getBotCheck } from './features/session/bot-check.ts';
import { hasGoogle } from './features/session/google.ts';
import { getSignInWay, hasEmailSignIn } from './features/session/sign-in-way.ts';
import { checkMailSettings } from './mail/mail-settings.ts';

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

export const USES = [
  'messages',
  'readings',
  'searches',
  'recordings',
  'pictures',
  'tryons',
] as const;

export type Use = (typeof USES)[number];

export const PLANS = ['free', 'paid'] as const;
export type Plan = (typeof PLANS)[number];

export interface Allowance {
  month: number;
  start: number;
}

const read = (name: string) => process.env[name]?.trim() ?? '';

const getSwitchedOff = () =>
  read('SWITCHED_OFF')
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);

export const isSwitchedOff = (name: Switch) =>
  getSwitchedOff().includes(name) || (name === 'shared-machines' && isSignUpOpen());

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

const getPlanSetting = (plan: Plan) => `${plan.toUpperCase()}_LIMITS`;

export const hasPlans = () => PLANS.every(plan => read(getPlanSetting(plan)));

type PlanLimits = Partial<Record<Use, Allowance>> & { storage?: number };

export function getPlanLimits(plan: Plan): PlanLimits {
  const limits: PlanLimits = {};

  for (const part of read(getPlanSetting(plan))
    .split(/[\s,]+/)
    .filter(Boolean)) {
    const [, name, month, start] = /^([a-z]+):(\d+)(?:\+(\d+))?$/.exec(part) ?? [];

    if (name === 'storage' && !start) {
      limits.storage = Number(month);
    } else if ((USES as readonly string[]).includes(name)) {
      limits[name as Use] = { month: Number(month), start: Number(start ?? 0) };
    } else {
      throw new Error(
        `${getPlanSetting(plan)} does not know ${part}. It takes storage:500, and ${USES.join(', ')} such as pictures:3 or pictures:3+27.`,
      );
    }
  }

  return limits;
}

export const isSignUpOpen = () => read('SIGN_UP') === 'open' && getSignInWay() === 'google';

export function getLegalPages(): LegalPages | undefined {
  const terms = read('TERMS_URL');
  const privacy = read('PRIVACY_URL');
  return terms && privacy ? { terms, privacy } : undefined;
}

export function getUpdateCopyDays(): number | null {
  const days = read('UPDATE_COPY_DAYS');
  return days ? Number(days) : null;
}

export const hasNightlyCopies = () => read('NIGHTLY_COPIES') !== 'off';

function checkSignUp() {
  if (!['', 'open', 'closed'].includes(read('SIGN_UP'))) {
    throw new Error('SIGN_UP must be open or closed.');
  }

  for (const name of ['TERMS_URL', 'PRIVACY_URL']) {
    if (read(name) && !/^https?:\/\/\S+$/.test(read(name))) {
      throw new Error(`${name} must be a web address that starts with https://.`);
    }
  }

  if (read('SIGN_UP') !== 'open') {
    return;
  }

  if (getSignInWay() !== 'google' || !(hasGoogle() || hasEmailSignIn())) {
    throw new Error('SIGN_UP=open needs Google sign-in: see SIGN_IN and GOOGLE_CLIENT_ID.');
  }

  if (hasEmailSignIn() && !getBotCheck()) {
    throw new Error(
      'SIGN_UP=open with EMAIL_SIGN_IN=on needs TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY, to keep bots out.',
    );
  }

  if (!getLegalPages()) {
    throw new Error('SIGN_UP=open needs TERMS_URL and PRIVACY_URL, for people to agree to.');
  }
}

function checkPlans() {
  const [set, ...others] = PLANS.filter(plan => read(getPlanSetting(plan)));
  if (set && !others.length) {
    throw new Error('FREE_LIMITS and PAID_LIMITS belong together: set both, or neither.');
  }

  PLANS.forEach(getPlanLimits);
}

function checkEmailSignIn() {
  if (!['', 'on', 'off'].includes(read('EMAIL_SIGN_IN'))) {
    throw new Error('EMAIL_SIGN_IN must be on or off.');
  }

  if (read('EMAIL_SIGN_IN') !== 'on') {
    return;
  }

  if (getSignInWay() !== 'google') {
    throw new Error('EMAIL_SIGN_IN=on belongs to SIGN_IN=google.');
  }

  checkMailSettings();
}

export function checkServerSettings() {
  checkEmailSignIn();
  checkSignUp();
  checkPlans();

  if (!/^([1-9]\d*)?$/.test(read('UPDATE_COPY_DAYS'))) {
    throw new Error('UPDATE_COPY_DAYS must be a whole number from 1, or empty to keep the copies.');
  }

  if (!['', 'open-meteo', 'met-norway'].includes(read('WEATHER'))) {
    throw new Error('WEATHER must be open-meteo or met-norway.');
  }

  if (
    read('WEATHER') === 'met-norway' &&
    !/^(https?:\/\/\S+|\S+@\S+)$/.test(read('WEATHER_CONTACT'))
  ) {
    throw new Error(
      'WEATHER=met-norway needs WEATHER_CONTACT: an email or web address where MET Norway can reach you.',
    );
  }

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
