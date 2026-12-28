import EasySpeech from 'easy-speech';
import { getPersonHeader } from '../../lib/api.ts';
import { removeMarkdown } from './plain-text.ts';
import { playSound, stopSound, usesOwnVoice } from './sound.ts';

const TOYS =
  /^(albert|bad news|bahh|bells|boing|bubbles|cellos|eddy|flo|fred|good news|grandma|grandpa|jester|junior|kathy|organ|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox)\b/i;

const BEST = /premium|natural|neural|siri/i;
const GOOD = /enhanced|google|online/i;

const getTag = (voice: SpeechSynthesisVoice) => voice.lang.replace('_', '-').toLowerCase();
const getLanguage = (tag: string) => tag.split('-')[0].toLowerCase();

export function chooseVoice(
  voices: SpeechSynthesisVoice[],
  language: string,
  preferred: readonly string[],
): SpeechSynthesisVoice | undefined {
  const regions = preferred.map(tag => tag.toLowerCase()).filter(tag => tag.includes('-'));

  const rate = (voice: SpeechSynthesisVoice) => {
    const label = `${voice.name} ${voice.voiceURI}`;
    const quality = (BEST.test(label) && 2) || (GOOD.test(label) && 1) || 0;
    const region = regions.includes(getTag(voice)) ? 1 : 0;
    return quality * 4 + region * 2 + (voice.default ? 1 : 0);
  };

  return voices
    .filter(voice => getLanguage(getTag(voice)) === getLanguage(language) && !TOYS.test(voice.name))
    .sort((one, other) => rate(other) - rate(one))[0];
}

const LONGEST = 180;

export function splitSentences(text: string, isWhole: boolean): string[] {
  const parts = [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(text)].map(
    ({ segment }) => segment,
  );

  return isWhole ? parts : parts.slice(0, -1);
}

const splitLong = (sentence: string) =>
  sentence.length > LONGEST ? sentence.split(/(?<=[,;:–]) /) : [sentence];

const LOADING_TIME = 2000;
const BEGINNING_TIME = 5000;
const giveUpAfter = (text: string) => 4000 + text.length * 150;

let language = 'en';

export const setLanguage = (tag: string) => {
  language = tag;
};

let round = 0;
let taken = 0;
let queue = Promise.resolve();
let onSound = () => {};
let hasFailed = false;
let waiting = new AbortController();

async function fetchVoice(text: string, signal: AbortSignal) {
  const response = await fetch('/api/say', {
    method: 'POST',
    credentials: 'same-origin',
    signal,
    headers: {
      'content-type': 'application/json',
      'x-dresser': '1',
      ...(getPersonHeader() && { 'x-dresser-who': getPersonHeader() }),
    },
    body: JSON.stringify({ text, language }),
  });
  if (!response.ok) {
    throw new Error('No voice');
  }

  return response.arrayBuffer();
}

let voicesLoaded: Promise<unknown> | undefined;

const loadVoices = () =>
  (voicesLoaded ??= EasySpeech.init({ quiet: true, maxTimeout: LOADING_TIME, interval: 100 }));

async function speakOnDevice(text: string, isWanted: () => boolean) {
  await loadVoices();

  if (!isWanted()) {
    return;
  }

  let hasBegun = false;
  let timer = 0;

  const giveUp = new Promise<void>(resolve => {
    timer = window.setTimeout(() => {
      if (hasBegun) {
        timer = window.setTimeout(resolve, giveUpAfter(text));
      } else {
        resolve();
      }
    }, BEGINNING_TIME);
  });

  await Promise.race([
    EasySpeech.speak({
      text,
      voice: chooseVoice(speechSynthesis.getVoices(), language, navigator.languages),
      force: true,
      ...({ noStop: true } as object),
      start: () => {
        hasBegun = true;

        if (isWanted()) {
          onSound();
        } else {
          speechSynthesis.cancel();
        }
      },
    }),
    giveUp,
  ]).finally(() => clearTimeout(timer));

  if (!hasBegun && isWanted()) {
    speechSynthesis.cancel();
    throw new Error('No sound');
  }
}

function addSentence(sentence: string) {
  const text = removeMarkdown(sentence).trim();
  if (!/[\p{L}\p{N}]/u.test(text)) {
    return;
  }

  const mine = round;
  const isWanted = () => mine === round && !hasFailed;
  const made = usesOwnVoice() ? fetchVoice(text, waiting.signal) : null;
  made?.catch(() => {});

  const speak = async () => {
    const isHeard =
      !!made &&
      (await made
        .then(sound => playSound(sound, isWanted, onSound))
        .then(
          () => true,
          () => false,
        ));
    if (!isHeard && isWanted()) {
      await speakOnDevice(text, isWanted);
    }
  };

  queue = queue.then(async () => {
    if (isWanted()) {
      await speak().catch(() => {
        hasFailed ||= mine === round;
      });
    }
  });
}

export function startReading(whenHeard: () => void) {
  stopReading();
  taken = 0;
  hasFailed = false;
  onSound = whenHeard;
}

export function readAlong(answer: string, isWhole = false) {
  for (const sentence of splitSentences(answer.slice(taken), isWhole)) {
    taken += sentence.length;
    splitLong(sentence).forEach(addSentence);
  }
}

export async function finishReading(answer: string): Promise<'read' | 'stopped' | 'failed'> {
  const mine = round;
  readAlong(answer, true);
  await queue;

  if (mine !== round) {
    return 'stopped';
  }

  return hasFailed ? 'failed' : 'read';
}

export function stopReading() {
  round += 1;
  queue = Promise.resolve();
  waiting.abort();
  waiting = new AbortController();
  stopSound();

  if ('speechSynthesis' in window && (speechSynthesis.speaking || speechSynthesis.pending)) {
    speechSynthesis.cancel();
  }
}
