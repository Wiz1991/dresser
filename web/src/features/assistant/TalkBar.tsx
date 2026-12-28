import { useEffect, useRef } from 'react';
import { Logo } from '../../components/Logo.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { cn } from '../../lib/cn.ts';
import { isCalm } from '../../lib/motion/play.ts';
import { useScreenAwake } from '../../lib/use-screen-awake.ts';
import { focusMessageField, useAssistant } from './assistant-store.ts';
import { endTalk, interrupt } from './talk.ts';
import { onLevel } from './voice.ts';

type Phase = 'listening' | 'working' | 'speaking';

const WORDS: Record<Phase, { state: string; tap: string }> = {
  listening: { state: 'Listening', tap: 'Send' },
  working: { state: 'One moment', tap: 'Interrupt' },
  speaking: { state: 'Speaking', tap: 'Interrupt' },
};

function usePhase(): Phase {
  const { voice, isSpeaking } = useAssistant();
  if (voice === 'on' || voice === 'asking') {
    return 'listening';
  }

  return isSpeaking ? 'speaking' : 'working';
}

const SHUT = 0.8;
const PULLED = 1.06;

function Drawers({ phase }: { phase: Phase }) {
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const drawers = box.current;
    if (!drawers || phase !== 'listening' || isCalm()) {
      return;
    }

    const showLevel = (level: number) =>
      drawers.style.setProperty('--drawer', String(SHUT + level * (PULLED - SHUT)));

    showLevel(0);
    const stop = onLevel(showLevel);

    return () => {
      stop();
      drawers.style.removeProperty('--drawer');
    };
  }, [phase]);

  return (
    <span
      ref={box}
      className={cn(
        'drawer',
        phase === 'working' && 'animate-drawer-slow',
        phase === 'speaking' && 'animate-drawer',
      )}
    >
      <Logo size={36} />
    </span>
  );
}

export function TalkBar() {
  const phase = usePhase();
  useScreenAwake();
  const { state, tap } = WORDS[phase];

  return (
    <div className="flex items-center gap-1">
      <IconButton icon="close" label="Stop talking" onClick={() => endTalk()} />
      <button
        type="button"
        aria-label={tap}
        title={tap}
        onClick={interrupt}
        className={cn(
          'press flex h-24 min-w-0 flex-1 items-center justify-center gap-4 rounded-lg border text-base [-webkit-tap-highlight-color:transparent]',
          phase === 'listening' && 'border-foreground bg-foreground text-background',
        )}
      >
        <Drawers phase={phase} />
        <span className="min-w-24 text-left" role="status">
          {state}
        </span>
      </button>
      <IconButton
        icon="keyboard"
        label="Write"
        onClick={() => {
          endTalk();
          focusMessageField();
        }}
      />
    </div>
  );
}
