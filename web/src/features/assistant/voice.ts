import type { State } from '../../../../domain/types.ts';
import { getAssistant, sendMessage, updateAssistant } from './assistant-store.ts';
import { recordSpeech } from './record-speech.ts';
import { closeSound, openSound, playCue, setAudioSession, setOwnVoice } from './sound.ts';
import {
  type EndListening,
  MICROPHONE_BLOCKED,
  NO_MICROPHONE,
  NOTHING_HEARD,
  type SpeechEvents,
} from './speech-events.ts';

interface SpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechWindow = Window &
  Partial<Record<'SpeechRecognition' | 'webkitSpeechRecognition', new () => SpeechRecognition>>;

function findBrowserSpeech() {
  const { SpeechRecognition, webkitSpeechRecognition } = window as SpeechWindow;
  return SpeechRecognition ?? webkitSpeechRecognition;
}

const FAILED = 'Speaking does not work right now';

const PROBLEMS: Record<string, string> = {
  aborted: '',
  'not-allowed': MICROPHONE_BLOCKED,
  'no-speech': NOTHING_HEARD,
  'audio-capture': NO_MICROPHONE,
};

const NEVER_WORKS = ['service-not-allowed', 'language-not-supported'];
const LEVEL_WHILE_SPEAKING = 0.6;

function listenInBrowser(events: SpeechEvents) {
  const recognition = new (findBrowserSpeech()!)();
  recognition.lang = navigator.language || 'en-GB';
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;
  const textBefore = getAssistant().text;
  let words = '';
  let isOver = false;

  recognition.onresult = ({ results }) => {
    words = Array.from(results, alternatives => alternatives[0].transcript).join(' ');
    events.onLevel(LEVEL_WHILE_SPEAKING);
    updateAssistant({ text: [textBefore.trim(), words.trim()].filter(Boolean).join(' ') });
  };

  recognition.onerror = ({ error }) => {
    if (isOver) {
      return;
    }

    isOver = true;
    updateAssistant({ text: textBefore });

    if (NEVER_WORKS.includes(error)) {
      events.onUnsupported();
    } else {
      events.onProblem(PROBLEMS[error] ?? FAILED);
    }
  };

  recognition.onend = () => {
    if (!isOver) {
      updateAssistant({ text: textBefore });
      events.onHeard(words, recognition.lang);
    }
  };

  events.onStart(isCancelled => {
    if (isCancelled) {
      isOver = true;
      updateAssistant({ text: textBefore, voice: 'off' });
      recognition.abort();
    } else {
      recognition.stop();
    }
  });

  try {
    recognition.start();

    if (getAssistant().isTalking) {
      playCue('listen');
    }

    updateAssistant({ voice: 'on' });
  } catch {
    events.onProblem(FAILED);
  }
}

const READING_TIME = 700;

let way: 'server' | 'browser' | null = null;
let isUnsupported = false;
let endListening: EndListening | null = null;

function findWay(state: State) {
  if (isUnsupported || !window.isSecureContext) {
    return null;
  }

  const canRecord = !!navigator.mediaDevices?.getUserMedia && 'MediaRecorder' in window;
  if (state.can?.hear && canRecord) {
    return 'server';
  }

  return findBrowserSpeech() ? 'browser' : null;
}

export function canHear(state: State) {
  way = findWay(state);
  setOwnVoice(!!state.can?.speak);
  return way;
}

let showLevel = (_level: number) => {};

export function onLevel(listener: (level: number) => void) {
  showLevel = listener;

  return () => {
    showLevel = () => {};
  };
}

function finishListening() {
  endListening = null;
  showLevel(0);

  if (!getAssistant().isTalking) {
    closeSound();
  }
}

const showProblem = (voiceProblem: string) => updateAssistant({ voiceProblem });

function takeWords(heard: string) {
  const text = [getAssistant().text.trim(), heard].filter(Boolean).join(' ');
  updateAssistant({ text });

  setTimeout(() => {
    if (getAssistant().text.endsWith(heard)) {
      void sendMessage();
    }
  }, READING_TIME);
}

type Outcome = Pick<SpeechEvents, 'onHeard' | 'onProblem'>;
const TO_THE_BOX: Outcome = { onHeard: takeWords, onProblem: showProblem };

const eventsFor = ({ onHeard, onProblem }: Outcome): SpeechEvents => ({
  onStart: end => {
    endListening = end;
  },
  onLevel: level => showLevel(level),
  onHeard: (words, language) => {
    finishListening();
    updateAssistant({ voice: 'off' });

    if (words.trim()) {
      onHeard(words.trim(), language);
    } else {
      onProblem(NOTHING_HEARD);
    }
  },
  onProblem: (problem, canTryAgain) => {
    finishListening();
    updateAssistant({ voice: 'off' });
    onProblem(problem, canTryAgain);
  },
  onUnsupported: () => {
    isUnsupported = true;
    way = null;
    finishListening();
    updateAssistant({ voice: 'off' });
    onProblem('Speaking does not work in this browser');
  },
});

export async function startListening(outcome = TO_THE_BOX) {
  if (getAssistant().voice !== 'off' || !way) {
    return;
  }

  updateAssistant({ voice: 'asking', voiceProblem: '' });
  setAudioSession('play-and-record');
  openSound();
  return way === 'server' ? recordSpeech(eventsFor(outcome)) : listenInBrowser(eventsFor(outcome));
}

export function cancelListening() {
  if (endListening) {
    endListening(true);
    finishListening();
  }
}

export const finishSentence = () => endListening?.();
