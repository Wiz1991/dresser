import { loadReadingVoice } from './model.ts';

export interface Ask {
  text: string;
  language: string;
}

export interface Reply {
  sound?: Uint8Array;
  error?: string;
}

const voice = loadReadingVoice();
voice.catch(() => {});

process.on('disconnect', () => process.exit(0));

process.on('message', async ({ text, language }: Ask) => {
  const reply: Reply = await voice
    .then(say => say(text, language))
    .then(
      sound => ({ sound }),
      error => ({ error: String(error).slice(0, 200) }),
    );

  process.send!(reply);
});
