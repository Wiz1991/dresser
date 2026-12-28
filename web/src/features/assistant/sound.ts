import { create } from 'zustand';
import { readStored, writeStored } from '../../lib/stored.ts';

const STORAGE_KEY = 'dresser:silent';

export const useSilence = create<{ isSilent: boolean }>(() => ({
  isSilent: readStored(STORAGE_KEY) === 'yes',
}));

export function setSilent(isSilent: boolean) {
  writeStored(STORAGE_KEY, isSilent ? 'yes' : null);
  useSilence.setState({ isSilent });
}

let hasOwnVoice = false;

export const setOwnVoice = (isThere: boolean) => {
  hasOwnVoice = isThere;
};

export const usesOwnVoice = () => hasOwnVoice;
export const canSpeak = () => hasOwnVoice || 'speechSynthesis' in window;
export const hasSpeech = () => canSpeak() && !useSilence.getState().isSilent;

let sound: AudioContext | null = null;

type AudioSession = { type: 'auto' | 'playback' | 'play-and-record' };

export function setAudioSession(type: AudioSession['type']) {
  const { audioSession } = navigator as Navigator & { audioSession?: AudioSession };
  if (audioSession) {
    audioSession.type = type;
  }
}

export function openSound() {
  sound ??= new AudioContext();
  void sound.resume().catch(() => {});
  return sound;
}

export function closeSound() {
  void sound?.close().catch(() => {});
  sound = null;
  setAudioSession('auto');
}

export function allowSpeaking() {
  openSound();

  if (!hasOwnVoice && !speechSynthesis.speaking) {
    const nothing = new SpeechSynthesisUtterance(' ');
    nothing.volume = 0;
    speechSynthesis.speak(nothing);
  }
}

const CUES = {
  listen: [660, 880],
  think: [440],
  end: [880, 660],
  fail: [262, 262],
};

const NOTE = 0.09;
const LOUDNESS = { listen: 0.16, think: 0.05, end: 0.12, fail: 0.18 };
export const CUE_TIME = 2 * NOTE * 1000 + 60;

export function playCue(name: keyof typeof CUES) {
  if (sound?.state !== 'running') {
    return;
  }

  const { currentTime, destination } = sound;

  for (const [index, pitch] of CUES[name].entries()) {
    const from = currentTime + index * NOTE;
    const note = sound.createOscillator();
    const volume = sound.createGain();
    note.frequency.value = pitch;
    volume.gain.setValueAtTime(0, from);
    volume.gain.linearRampToValueAtTime(LOUDNESS[name], from + 0.015);
    volume.gain.exponentialRampToValueAtTime(0.0001, from + NOTE);
    note.connect(volume).connect(destination);
    note.start(from);
    note.stop(from + NOTE);
  }
}

const WAKING_TIME = 2000;

async function wakeSound() {
  const awake = openSound();
  const until = performance.now() + WAKING_TIME;

  while (awake.state !== 'running') {
    if (performance.now() > until) {
      throw new Error('No sound');
    }

    await new Promise(resolve => setTimeout(resolve, 50));
    void awake.resume().catch(() => {});
  }

  return awake;
}

let playing: AudioBufferSourceNode | null = null;

export async function playSound(file: ArrayBuffer, isWanted: () => boolean, onStart: () => void) {
  const awake = await wakeSound();
  const buffer = await awake.decodeAudioData(file);

  if (!isWanted()) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const source = awake.createBufferSource();
    source.buffer = buffer;
    source.connect(awake.destination);
    const tooLate = setTimeout(() => reject(new Error('No sound')), buffer.duration * 1000 + 3000);

    source.onended = () => {
      clearTimeout(tooLate);
      resolve();
    };

    playing = source;
    source.start();
    onStart();
  });
}

export function stopSound() {
  playing?.stop();
  playing = null;
}
