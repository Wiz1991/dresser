import { getAssistant, sendMessage, updateAssistant, useAssistant } from './assistant-store.ts';
import { stopAnswer } from './conversation.ts';
import { allowSpeaking, closeSound, hasSpeech, playCue, setAudioSession } from './sound.ts';
import { finishReading, readAlong, setLanguage, startReading, stopReading } from './speaker.ts';
import { NOTHING_HEARD } from './speech-events.ts';
import { cancelListening, finishSentence, startListening } from './voice.ts';

const THE_END =
  /^(stop|stop listening|that's all|that is all|that's it|thanks|thank you|bye|goodbye)[.!]?$/i;

const isTheEnd = (words: string) => THE_END.test(words.trim().replace('’', "'"));

const NO_VOICE =
  'The answer could not be read out. Check the volume and silent mode, then tap the microphone.';

const MOST_WITHOUT_TAP = 20;

let isAnswering = false;
let saidCount = 0;

const isWorking = () => {
  const { isTalking, isSpeaking, voice } = getAssistant();
  return isTalking && !isSpeaking && voice !== 'on' && voice !== 'asking';
};

const TICK_TIME = 2200;
let ticking = 0;

useAssistant.subscribe(() => {
  if (isWorking() && !ticking) {
    playCue('think');
    ticking = window.setInterval(() => playCue('think'), TICK_TIME);
  } else if (!isWorking() && ticking) {
    clearInterval(ticking);
    ticking = 0;
  }
});

export function startTalk() {
  if (!hasSpeech()) {
    updateAssistant({ isTalking: false });
    void startListening();
    return;
  }

  allowSpeaking();
  saidCount = 0;
  updateAssistant({ isTalking: true });
  listen();
}

function listen() {
  if (!getAssistant().isTalking) {
    return;
  }

  void startListening({
    onHeard: (words, language) => {
      if (isTheEnd(words)) {
        endTalk('end');
        return;
      }

      setLanguage(language);
      setAudioSession('playback');
      updateAssistant({ text: words });
      void sendMessage();
    },
    onProblem: (problem, canTryAgain) => void sayProblem(problem, canTryAgain),
  });
}

async function sayProblem(problem: string, canTryAgain = false) {
  if (!getAssistant().isTalking) {
    return;
  }

  setAudioSession('playback');

  if (!problem || (problem === NOTHING_HEARD && saidCount)) {
    endTalk('end');
    return;
  }

  updateAssistant({ voiceProblem: problem });
  playCue('fail');
  setLanguage('en');
  startReading(showSpeaking);
  const result = await finishReading(problem);
  if (result === 'stopped') {
    return;
  }

  updateAssistant({ isSpeaking: false });

  if (canTryAgain && result === 'read') {
    listen();
  } else {
    endTalk();
  }
}

const showSpeaking = () => updateAssistant({ isSpeaking: true });

export function beginAnswer() {
  cancelListening();
  setAudioSession('playback');
  saidCount += 1;
  isAnswering = true;
  updateAssistant({ isLastAnswer: false });
  startReading(showSpeaking);
}

export function followAnswer(words: string) {
  if (isAnswering) {
    readAlong(words);
  }
}

export async function endAnswer(words: string, problem?: string) {
  if (!isAnswering) {
    return;
  }

  isAnswering = false;

  if (problem) {
    playCue('fail');
  }

  const result = await finishReading([words, problem].filter(Boolean).join('\n'));
  if (result === 'stopped' || !getAssistant().isTalking) {
    return;
  }

  updateAssistant({ isSpeaking: false });

  if (result === 'failed') {
    endTalk('fail');
    updateAssistant({ voiceProblem: NO_VOICE });
    return;
  }

  if (getAssistant().isLastAnswer || saidCount >= MOST_WITHOUT_TAP) {
    endTalk('end');
  } else {
    listen();
  }
}

export function interrupt() {
  const { voice } = getAssistant();

  if (voice === 'on') {
    finishSentence();
    return;
  }

  if (voice !== 'off') {
    return;
  }

  allowSpeaking();
  saidCount = 1;

  if (isAnswering) {
    isAnswering = false;
    void stopAnswer();
  }

  stopReading();
  updateAssistant({ isSpeaking: false });
  listen();
}

export function endTalk(cue?: 'end' | 'fail') {
  isAnswering = false;
  stopReading();
  updateAssistant({ isTalking: false, isSpeaking: false });
  cancelListening();

  if (cue) {
    playCue(cue);
  }

  setTimeout(() => {
    if (!getAssistant().isTalking) {
      closeSound();
    }
  }, 500);
}
