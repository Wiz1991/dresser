import { googleModelCapabilities } from '@ai-sdk/google';
import { openaiModelCapabilities } from '@ai-sdk/openai';
import {
  getApiKey,
  getConfiguredServices,
  getOwnServer,
  getServiceAccess,
  getServicesWithKey,
  readEnv,
  SERVICES,
  type Service,
} from './services.ts';

export interface Can {
  images: boolean;
  pdf: boolean;
  web: boolean;
  schema: boolean;
}

export type Need = Partial<Can>;

export interface Chosen {
  from: Service;
  model: string;
  can: Can;
}

export type Job = 'label' | 'look' | 'find' | 'search' | 'words' | 'think';

const LITE = 'gemini-3.5-flash-lite';

const SMALLER: Partial<Record<Service, Partial<Record<Job, string>>>> = {
  openrouter: {
    label: 'anthropic/claude-haiku-5.5',
    words: 'anthropic/claude-haiku-5.5',
    look: `google/${LITE}`,
    find: `google/${LITE}`,
    search: `google/${LITE}`,
  },
  anthropic: { label: 'claude-haiku-5-5', look: 'claude-haiku-5-5', words: 'claude-haiku-5-5' },
  gemini: { look: LITE, find: LITE, search: LITE, words: LITE },
};

const FIRST: Partial<Record<Job, Service>> = { search: 'openrouter' };

export function getModelChoices(need: Need = {}, job?: Job): Chosen[] {
  const { named, bad } = getConfiguredServices();
  if (bad) {
    return [];
  }

  const isNamed = named.length > 0;
  const kind = named[0]?.model ? undefined : job;

  const candidates = (
    isNamed ? named : getServicesWithKey().map(from => ({ from, model: undefined }))
  ).map(({ from, model: own }) => {
    const model = own ?? (kind && SMALLER[from]?.[kind]) ?? SERVICES[from].text!;
    return { from, model, can: can(from, model, !!own) };
  });

  const first = kind && FIRST[kind];

  const rank = (one: Chosen) =>
    (canDo(one, need) ? 0 : 4) +
    (isNamed && isTurnedDown(one.from) ? 2 : 0) +
    (isNamed && first && one.from !== first ? 1 : 0);

  return candidates.sort((a, b) => rank(a) - rank(b)).slice(0, isNamed ? undefined : 1);
}

export function getLargerModel({ from, model, can }: Chosen, job?: Job): Chosen | undefined {
  const isNamed = !!getConfiguredServices().named[0]?.model;
  const isSmaller = !isNamed && job && SMALLER[from]?.[job] === model;
  return isSmaller ? { from, can, model: SERVICES[from].text! } : undefined;
}

export const canDo = ({ can }: Chosen, need: Need) =>
  (Object.keys(need) as (keyof Can)[]).every(ability => !need[ability] || can[ability]);

export const getModelKey = ({ from, model }: Chosen) =>
  `${from} ${getOwnServer()?.url ?? ''} ${model}`;

const HALF_AN_HOUR = 18e5;
const until = new Map<string, number>();
const getAccount = (from: Service) => `${from} ${getApiKey(from) ?? ''}`;
const isTurnedDown = (from: Service) => (until.get(getAccount(from)) ?? 0) > Date.now();

export const markServiceRefused = (from: Service) =>
  until.set(getAccount(from), Date.now() + HALF_AN_HOUR);

const EVERYTHING: Can = { images: true, pdf: true, web: true, schema: true };
const NOTHING: Can = { images: false, pdf: false, web: false, schema: false };

function can(from: Service, model: string, isNamed: boolean): Can {
  if (from === 'other') {
    return { images: true, pdf: false, web: false, schema: true };
  }
  if (!isNamed) {
    return EVERYTHING;
  }
  if (from === 'openrouter') {
    return routerList.models.get(model.replace(/:\w+$/, '')) ?? { ...EVERYTHING, pdf: false };
  }

  if (from === 'openai') {
    const known = openaiModelCapabilities(model)?.endpoints.responses?.capabilities;
    const isOld = /^(gpt-3|o1-mini|o3-mini|gpt-4$|gpt-4-)/.test(model);

    return !known && isOld
      ? NOTHING
      : fromPackage(known, known?.tools?.usage !== false && !/4\.1-nano/.test(model));
  }

  if (from === 'gemini') {
    const known = googleModelCapabilities(model)?.endpoints.generateContent?.capabilities;
    return fromPackage(known, known?.tools?.googleSearch !== false);
  }

  return EVERYTHING;
}

type Known = { inputs?: { image?: unknown }; objectGeneration?: unknown } | undefined;

function fromPackage(known: Known, web: boolean): Can {
  const images = known?.inputs?.image !== false;
  return { images, pdf: images, web, schema: known?.objectGeneration !== false };
}

const routerList = { until: 0, models: new Map<string, Can>() };

interface RouterEntry {
  id: string;
  architecture?: { input_modalities?: string[] };
  supported_parameters?: string[];
}

export async function loadRouterModels() {
  const isNeeded = readEnv('AI_MODEL') && getConfiguredServices().named[0]?.from === 'openrouter';
  if (!isNeeded || routerList.until > Date.now()) {
    return;
  }

  try {
    const response = await fetch(`${getServiceAccess('openrouter').baseURL}/models`, {
      signal: AbortSignal.timeout(10_000),
      redirect: 'error',
    });

    const { data } = (await response.json()) as { data: RouterEntry[] };
    routerList.models = new Map(data.map(entry => [entry.id, getRouterAbilities(entry)]));
    routerList.until = Date.now() + 864e5;
  } catch {
    routerList.until = Date.now() + 3e5;
  }
}

function getRouterAbilities({
  architecture,
  supported_parameters: settings = [],
}: RouterEntry): Can {
  const inputs = architecture?.input_modalities ?? ['text'];

  return {
    images: inputs.includes('image'),
    pdf: inputs.includes('file'),
    web: settings.includes('tools'),
    schema: settings.includes('structured_outputs'),
  };
}
