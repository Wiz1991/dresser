import { AsyncLocalStorage } from 'node:async_hooks';
import type { Plan } from '../server-settings.ts';

export type Service = 'anthropic' | 'openai' | 'gemini' | 'openrouter' | 'other';

interface Facts {
  name: string;
  env: string;
  address?: string;
  text?: string;
  hears?: string;
}

export const SERVICES: Record<Service, Facts> = {
  anthropic: {
    name: 'Anthropic',
    env: 'ANTHROPIC_API_KEY',
    address: 'https://api.anthropic.com/v1',
    text: 'claude-sonnet-5-6',
  },
  openai: {
    name: 'OpenAI',
    env: 'OPENAI_API_KEY',
    address: 'https://api.openai.com/v1',
    text: 'gpt-6.2-sol',
    hears: 'gpt-transcribe',
  },
  gemini: {
    name: 'Google',
    env: 'GEMINI_API_KEY',
    address: 'https://generativelanguage.googleapis.com/v1beta',
    text: 'gemini-helium',
    hears: 'gemini-transcribe-1',
  },
  openrouter: {
    name: 'OpenRouter',
    env: 'OPENROUTER_API_KEY',
    address: 'https://openrouter.ai/api/v1',
    text: 'anthropic/claude-sonnet-5.6',
    hears: 'nvidia/nemotron-3.5-transcribe',
  },
  other: { name: 'the address in AI_BASE_URL', env: 'AI_BASE_URL' },
};

const ALL = Object.keys(SERVICES) as Service[];
const HEARING: Service[] = ['openai', 'gemini', 'openrouter', 'other'];

export const readEnv = (name: string) => process.env[name]?.trim() || undefined;

const planStorage = new AsyncLocalStorage<Plan | null>();

export const runWithKeysOf = <T>(plan: Plan | null, work: () => T): T =>
  planStorage.run(plan, work);

export async function* streamWithKeysOf<T>(
  plan: Plan | null,
  stream: AsyncGenerator<T>,
): AsyncGenerator<T> {
  const getNext = () => runWithKeysOf(plan, () => stream.next());

  try {
    for (let part = await getNext(); !part.done; part = await getNext()) {
      yield part.value;
    }
  } finally {
    await runWithKeysOf(plan, () => stream.return(undefined));
  }
}

const readPlanKey = (plan: Plan, service: Service) =>
  readEnv(`${plan.toUpperCase()}_${SERVICES[service].env}`);

const KEYED = ALL.filter(service => service !== 'other');

export function getApiKey(service: Service): string | undefined {
  if (service === 'other') {
    return undefined;
  }

  const plan = planStorage.getStore();

  return plan && KEYED.some(one => readPlanKey(plan, one))
    ? readPlanKey(plan, service)
    : readEnv(SERVICES[service].env);
}

export const getServicesWithKey = () => ALL.filter(getApiKey);

export function getServiceAccess(service: Exclude<Service, 'other'>) {
  const usual = SERVICES[service].address!;
  const address = readEnv(`${service.toUpperCase()}_BASE_URL`)?.replace(/\/+$/, '') ?? usual;
  const hasVersion = /\/v\d+\w*$/.test(address);

  return {
    apiKey: getApiKey(service),
    baseURL: hasVersion ? address : address + usual.slice(usual.lastIndexOf('/')),
  };
}

export function getOwnServer(): { url: string; key?: string } | null {
  const url = URL.parse(readEnv('AI_BASE_URL') ?? '');
  if (!url || !/^https?:$/.test(url.protocol)) {
    return null;
  }
  if (url.pathname === '/') {
    url.pathname = '/v1';
  }

  return { url: url.href.replace(/\/+$/, ''), key: readEnv('AI_API_KEY') };
}

const ALIAS: Record<string, Service> = { claude: 'anthropic', chatgpt: 'openai', google: 'gemini' };
const getServiceNamed = (name: string) => ALIAS[name] ?? (name as Service);

function getRefusalReason(part: 'AI' | 'VOICE', name: string, model?: string): string | undefined {
  const able = part === 'AI' ? ALL : HEARING;
  const from = getServiceNamed(name);

  if (!able.includes(from)) {
    const why = part === 'AI' ? 'is unknown' : 'cannot do this';
    return `${part}_PROVIDER is "${name}", which ${why}. Use one of: ${able.join(', ')}.`;
  }

  if (from !== 'other') {
    const { env } = SERVICES[from];
    return getApiKey(from) ? undefined : `${part}_PROVIDER is ${from}, but ${env} is empty.`;
  }

  if (!getOwnServer()) {
    const state = readEnv('AI_BASE_URL') ? 'not a web address' : 'empty';
    return `AI_BASE_URL is ${state}, but ${part}_PROVIDER is other.`;
  }

  return model
    ? undefined
    : `${part}_MODEL is empty. An address of your own needs the name of a model.`;
}

interface ConfiguredServices {
  named: { from: Service; model?: string }[];
  bad?: string;
  hint?: string;
}

export function getConfiguredServices(): ConfiguredServices {
  const model = readEnv('AI_MODEL');
  const text = readEnv('AI_PROVIDER')?.toLowerCase() ?? (readEnv('AI_BASE_URL') && 'other');

  if (!text) {
    const hint = 'AI_MODEL is ignored, because AI_PROVIDER does not say whose model it is.';
    return { named: [], hint: model && hint };
  }

  const names = new Set(text.split(',').flatMap(name => name.trim() || []));

  const all = [...names].map((name, index) => {
    const one = { from: getServiceNamed(name), model: index ? undefined : model };
    return { ...one, bad: getRefusalReason('AI', name, one.model) };
  });

  const named = all.filter(({ bad }) => !bad);
  const problems = all.flatMap(({ bad }) => bad ?? []).join(' ');

  if (!named.length) {
    return { named, bad: problems || 'AI_PROVIDER names no service.' };
  }

  return { named, hint: problems && `${problems} The others in AI_PROVIDER are used.` };
}

export function getVoiceService(): { from?: Service; model?: string; bad?: string } {
  const name = readEnv('VOICE_PROVIDER')?.toLowerCase();
  const model = readEnv('VOICE_MODEL');

  if (name === 'off' || name === 'none') {
    return {};
  }

  const bad = name && getRefusalReason('VOICE', name, model);
  if (bad) {
    return { bad };
  }

  const able = getServicesWithKey().filter(service => SERVICES[service].hears);
  const forText = getConfiguredServices().named[0]?.from;
  const from = name ? getServiceNamed(name) : (able.find(one => one === forText) ?? able[0]);
  return from ? { from, model: model ?? SERVICES[from].hears } : {};
}
