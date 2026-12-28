import { isIP } from 'node:net';
import type { FlatLay, State, TryOn } from '../../domain/types.ts';
import { hasReadingVoice } from '../features/assistant/reading-voice/model.ts';
import { isPublic } from '../http/network-address.ts';
import { hasAI, hasSearch } from './language.ts';
import { type Chosen, getModelChoices } from './models.ts';
import { getProductModel, getTryOnModel, hasPictures } from './picture-models.ts';
import {
  getConfiguredServices,
  getOwnServer,
  getVoiceService,
  readEnv,
  SERVICES,
  type Service,
} from './services.ts';

export const getAbilities = (): State['can'] => ({
  read: hasAI(),
  search: hasSearch(),
  pictures: hasPictures(),
  tryon: hasPictures(),
  hear: !!getVoiceService().model,
  speak: hasReadingVoice(),
});

export function getServiceName(): { read?: string; tryon?: string } {
  const readers = new Set(getModelChoices().map(({ from }) => serviceName(from)));

  return {
    ...(readers.size && { read: [...readers].join(' or ') }),
    ...(hasPictures() && { tryon: SERVICES.openrouter.name }),
  };
}

function serviceName(service: Service) {
  if (service !== 'other') {
    return SERVICES[service].name;
  }

  const { url } = getOwnServer()!;
  return atHome(url) ? 'a server of its own' : new URL(url).host;
}

const atHome = (url: string) => {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');

  return isIP(host)
    ? !isPublic(host)
    : !host.includes('.') || /\.(localhost|local|internal|lan|home|arpa)$/i.test(host);
};

export function logAbilities(log: { info: Function; warn: Function }) {
  const { bad, hint } = getConfiguredServices();
  if (bad || hint) {
    log.warn(bad ? `${bad} That part stays off.` : hint);
  }

  const pictures = readEnv('IMAGE_PROVIDER')?.toLowerCase();

  if (pictures && pictures !== 'openrouter') {
    log.warn(
      `IMAGE_PROVIDER is ${pictures}. Pictures come from openrouter only, so they stay off.`,
    );
  }

  const speech = getVoiceService();
  if (speech.bad) {
    log.warn(`${speech.bad} That part stays off.`);
  }

  log.info(
    {
      voice: speech.model ? `${speech.from}:${speech.model}` : 'off',
      text: sortByOrder(getModelChoices()),
      search: sortByOrder(getModelChoices({ web: true }, 'search').filter(({ can }) => can.web)),
      flatlay: hasPictures() ? getProductModel().id : 'off',
      tryon: hasPictures() ? getTryOnModel().id : 'off',
    },
    'AI services',
  );
}

const sortByOrder = (models: Chosen[]) =>
  models.map(({ from, model }) => `${from}:${model}`).join(', then ') || 'off';

export const toPublicFlatLay = ({ calls: _calls, ...flatLay }: FlatLay): FlatLay => ({
  ...flatLay,
  candidates: flatLay.candidates.map(({ model: _model, ...candidate }) => candidate),
});

export const toPublicTryOn = ({ calls: _calls, model: _model, ...tryOn }: TryOn): TryOn => tryOn;
