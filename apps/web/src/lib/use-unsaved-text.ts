import { useEffect, useRef, useState } from 'react';

export function useUnsavedText(saved: string, save: (text: string) => Promise<unknown>) {
  const [typed, setTyped] = useState<{ text: string } | null>(null);
  const sending = useRef<typeof typed>(null);

  const saveTyped = async () => {
    if (!typed || typed === sending.current) {
      return;
    }

    const text = typed.text.trim();
    sending.current = typed;
    const isSaved = text === saved || (await save(text));
    sending.current = null;

    if (isSaved) {
      setTyped(current => (current === typed ? null : current));
    }
  };

  const latest = useRef(saveTyped);
  latest.current = saveTyped;
  const finish = () => latest.current();

  useEffect(
    () => () => {
      finish();
    },
    [],
  );

  return {
    text: typed?.text ?? saved,
    change: (text: string) => setTyped({ text }),
    finish,
    reset: () => setTyped(null),
  };
}
