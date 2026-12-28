// What this deployment can do with AI. Screens show only what is there, and never hear which service does it.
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

/** The one place that names a service: the question before a photo of a person is sent there. */
export function getServiceName(): { read?: string; tryon?: string } {
  const readers = new Set(getModelChoices().map(({ from }) => serviceName(from)));
  return {
    // each of them may get the photo: the second one when the first turns this server down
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

/** On this machine or in the home network. */
const atHome = (url: string) => {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  return isIP(host)
    ? !isPublic(host)
    : !host.includes('.') || /\.(localhost|local|internal|lan|home|arpa)$/i.test(host);
};

/** Said once at the start: what is used, and why something stays off. */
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
      text: inOrder(getModelChoices()),
      search: inOrder(getModelChoices({ web: true }, 'search').filter(({ can }) => can.web)),
      flatlay: hasPictures() ? getProductModel().id : 'off',
      tryon: hasPictures() ? getTryOnModel().id : 'off',
    },
    'AI services',
  );
}

const inOrder = (models: Chosen[]) =>
  models.map(({ from, model }) => `${from}:${model}`).join(', then ') || 'off';

/* Pictures as screens get them: without the service that made them and what it was asked. */
export const toPublicFlatLay = ({ calls: _calls, ...flatLay }: FlatLay): FlatLay => ({
  ...flatLay,
  candidates: flatLay.candidates.map(({ model: _model, ...candidate }) => candidate),
});
export const toPublicTryOn = ({ calls: _calls, model: _model, ...tryOn }: TryOn): TryOn => tryOn;
