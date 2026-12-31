import { askBinding, askServer, setImages } from '@komoda/pictures/cloudflare-images.ts';
import { type MailBinding, setMail } from '../stand-ins/deliver.ts';
import { setVoice } from './ask-voice.ts';

export interface Env {
  KOMODA: DurableObjectNamespace;
  IMAGE_PROCESSOR?: DurableObjectNamespace;
  IMAGE_PROCESSOR_URLS?: string;
  VOICE?: DurableObjectNamespace;
  VOICE_AT?: string;
  PICTURES?: R2Bucket;
  IMAGES?: ImagesBinding;
  IMAGES_URL?: string;
  EMAIL?: MailBinding;
  TRY?: string;
  TRY_KEY?: string;
  MOVE_KEY?: string;
  FORWARD_KEY?: string;
  DRESSER_URL?: string;
}

export function prepare(env: Env) {
  setImages(env.IMAGES_URL ? askServer(env.IMAGES_URL) : env.IMAGES && askBinding(env.IMAGES));
  setMail(env.EMAIL);

  setVoice(findVoice(env));

  for (const [name, value] of Object.entries(env)) {
    if (typeof value === 'string') {
      process.env[name] = value;
    }
  }

  Object.assign(process.env, {
    DATA_DIR: '/tmp/data',
    MODELS_DIR: '/tmp/models',
    NODE_ENV: 'production',
    DRESSER_CUTOUT_SIDE: '2200',
    DRESSER_PHOTOS_AT_ONCE: '6',
    TRUST_PROXY: '1',
    NIGHTLY_COPIES: 'off',
  });
}

function findVoice({ VOICE, VOICE_AT }: Env) {
  const ask = (body?: BodyInit) => ({ method: body ? 'POST' : 'GET', body });

  if (VOICE_AT) {
    return (question?: BodyInit) => fetch(VOICE_AT, ask(question));
  }

  return (
    VOICE &&
    ((question?: BodyInit) => VOICE.getByName('voice').fetch('http://voice/', ask(question)))
  );
}
