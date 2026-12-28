import { MessageCircle, Mic } from 'lucide-react';
import { Suspense, useEffect, useLayoutEffect } from 'react';
import { Button } from '../../components/ui/button.tsx';
import { loadLater } from '../../lib/load-later.ts';
import { useRoute } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { closeAssistant, followHistory, openAssistant, useAssistant } from './assistant-store.ts';
import { canHear } from './voice.ts';

const LOAD_AFTER = 1500;

const AssistantSidebar = loadLater(() => import('./AssistantSidebar.tsx'), 'AssistantSidebar');

export function AssistantHost() {
  const { isOpen, takesRoom } = useAssistant();

  useEffect(() => {
    const timer = setTimeout(AssistantSidebar.load, LOAD_AFTER);
    const stopFollowing = followHistory();

    return () => {
      clearTimeout(timer);
      stopFollowing();
    };
  }, []);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('beside', takesRoom);
    return () => document.documentElement.classList.remove('beside');
  }, [takesRoom]);

  return isOpen ? (
    <Suspense>
      <AssistantSidebar />
    </Suspense>
  ) : null;
}

function usePageSubject() {
  const { name, id } = useRoute();
  return name === 'item' || name === 'trip' ? id : undefined;
}

export function AssistantButton() {
  const { isOpen } = useAssistant();
  const about = usePageSubject();

  return (
    <Button
      variant="outline"
      aria-expanded={isOpen}
      className="mr-1 h-10! gap-1.5 px-3 max-sm:hidden pointer-coarse:h-11!"
      onClick={() => (isOpen ? closeAssistant() : openAssistant({ about }))}
    >
      <MessageCircle size={18} strokeWidth={1.5} />
      Assistant
    </Button>
  );
}

export function AssistantTab() {
  const { state } = useApp();
  const { isOpen } = useAssistant();
  const about = usePageSubject();
  const hasMicrophone = !!canHear(state);
  const Drawn = hasMicrophone ? Mic : MessageCircle;

  return (
    <button
      type="button"
      aria-expanded={isOpen}
      onClick={() => openAssistant({ about, talk: hasMicrophone })}
      aria-label="Assistant"
      className="group hit-x grid flex-1 place-items-center [-webkit-tap-highlight-color:transparent] sm:hidden"
    >
      <span className="grid size-12 place-items-center rounded-full border bg-secondary transition-[scale] duration-(--snap-time) ease-(--snap) group-active:scale-90 group-active:duration-75">
        <Drawn size={22} strokeWidth={1.5} aria-hidden="true" />
      </span>
    </button>
  );
}
