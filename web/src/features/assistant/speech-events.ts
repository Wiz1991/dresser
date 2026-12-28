export const NOTHING_HEARD = 'Nothing heard';
export const MICROPHONE_BLOCKED = 'Microphone is blocked. Allow it in the settings of the browser.';
export const NO_MICROPHONE = 'No microphone found';

export type EndListening = (isCancelled?: boolean) => void;

export interface SpeechEvents {
  onStart: (end: EndListening) => void;
  onLevel: (level: number) => void;
  onHeard: (text: string, language: string) => void;
  onProblem: (problem: string, canTryAgain?: boolean) => void;
  onUnsupported: () => void;
}
