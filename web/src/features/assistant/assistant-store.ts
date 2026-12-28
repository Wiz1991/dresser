import { flushSync } from 'react-dom';
import { create } from 'zustand';
import { fadePage } from '../../lib/motion/fade-page.ts';
import { allowSpeaking, hasSpeech } from './sound.ts';

interface Context {
  about?: string;
  text?: string;
  send?: boolean;
  talk?: boolean;
}

interface AssistantState {
  isOpen: boolean;
  takesRoom: boolean;
  text: string;
  about?: string;
  isLoaded: boolean;
  step: string;
  voice: 'off' | 'asking' | 'on' | 'reading';
  voiceProblem: string;
  isTalking: boolean;
  isSpeaking: boolean;
  isLastAnswer: boolean;
}

export const useAssistant = create<AssistantState>(() => ({
  isOpen: false,
  takesRoom: false,
  text: '',
  isLoaded: false,
  step: '',
  voice: 'off',
  voiceProblem: '',
  isTalking: false,
  isSpeaking: false,
  isLastAnswer: false,
}));

export const getAssistant = useAssistant.getState;

export function updateAssistant(change: Partial<AssistantState>) {
  const state = getAssistant();
  const names = Object.keys(change) as (keyof AssistantState)[];
  if (names.some(name => state[name] !== change[name])) {
    useAssistant.setState(change);
  }
}

export const BESIDE_PAGE = '(min-width: 1024px)';
export const isBesidePage = () => matchMedia(BESIDE_PAGE).matches;

let field: HTMLTextAreaElement | null = null;

export const setMessageField = (element: HTMLTextAreaElement | null) => {
  field = element;
};

export const focusMessageField = () => field?.focus({ preventScroll: true });

function startTalking({ text, send, talk }: Context) {
  if (talk) {
    void import('./talk.ts').then(({ startTalk }) => startTalk());
  } else {
    focusMessageField();
  }

  if (send && text) {
    void sendMessage();
  }
}

export function openAssistant(context: Context = {}) {
  const isTalking = !!context.talk && hasSpeech();
  if (isTalking) {
    allowSpeaking();
  }

  flushSync(() =>
    updateAssistant({
      voiceProblem: '',
      ...('about' in context && { about: context.about }),
      ...(context.text !== undefined && { text: context.text }),
      isOpen: true,
      isTalking,
    }),
  );

  if (!isBesidePage() && !history.state?.assistant) {
    history.pushState({ ...history.state, assistant: true }, '');
  }

  startTalking(context);
  makeRoom();
}

function makeRoom() {
  const change = () => updateAssistant({ takesRoom: getAssistant().isOpen });

  if (isBesidePage() && !getAssistant().takesRoom) {
    fadePage(change);
  } else {
    change();
  }
}

const CLOSED = { isOpen: false, takesRoom: false };

export function closeAssistant() {
  if (history.state?.assistant) {
    history.back();
  } else if (isBesidePage()) {
    fadePage(() => updateAssistant(CLOSED));
  } else {
    updateAssistant(CLOSED);
  }
}

export function followHistory() {
  const follow = () => {
    if (!isBesidePage()) {
      const isOpen = !!history.state?.assistant;
      updateAssistant({ isOpen, takesRoom: isOpen });
    }
  };

  follow();
  addEventListener('popstate', follow);
  return () => removeEventListener('popstate', follow);
}

export async function sendMessage() {
  const text = getAssistant().text.trim();
  if (!text) {
    return;
  }

  const { askAssistant } = await import('./conversation.ts');
  if (await askAssistant(text)) {
    updateAssistant({ text: '' });
  }
}
