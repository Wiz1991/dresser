import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/cn.ts';
import { keepForExit } from '../../lib/motion/keep-for-exit.ts';
import { useRoute } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { AssistantPanel } from './AssistantPanel.tsx';
import { BESIDE_PAGE, closeAssistant, isBesidePage } from './assistant-store.ts';
import { endTalk } from './talk.ts';

function useIsOverPage() {
  const [isOverPage, setIsOverPage] = useState(() => !isBesidePage());

  useEffect(() => {
    const query = matchMedia(BESIDE_PAGE);
    const update = () => setIsOverPage(!query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return isOverPage;
}

const KEYBOARD_HEIGHT = 120;

function useVisibleHeight(isOn: boolean) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const element = document.getElementById('assistant');
    if (!isOn || !viewport || !element) {
      return;
    }

    const update = () => {
      element.style.height = `${viewport.height}px`;
      element.style.transform = viewport.offsetTop ? `translateY(${viewport.offsetTop}px)` : '';
      element.classList.toggle('typing', innerHeight - viewport.height > KEYBOARD_HEIGHT);
    };

    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);

    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      element.style.height = '';
      element.style.transform = '';
      element.classList.remove('typing');
    };
  }, [isOn]);
}

function usePageLock(isOn: boolean) {
  const { dismiss } = useApp();

  useEffect(() => {
    if (!isOn) {
      return;
    }

    dismiss();
    const page = document.querySelectorAll<HTMLElement>('#bar, #view, #view ~ nav');

    const setInert = (isInert: boolean) => {
      page.forEach(element => {
        element.inert = isInert;
      });
    };

    setInert(true);
    document.documentElement.classList.add('locked');

    return () => {
      setInert(false);
      document.documentElement.classList.remove('locked');
    };
  }, [isOn]);
}

function useFocusReturn(onLeave: () => void) {
  const opener = useRef(document.activeElement as HTMLElement | null);

  useEffect(
    () => () => {
      onLeave();

      if (opener.current?.isConnected) {
        opener.current.focus({ preventScroll: true });
      }
    },
    [],
  );
}

export function AssistantSidebar() {
  const { name: page } = useRoute();
  const isOverPage = useIsOverPage();
  useVisibleHeight(isOverPage);
  usePageLock(isOverPage);
  useFocusReturn(() => endTalk());

  return (
    <section
      ref={keepForExit}
      id="assistant"
      aria-label="Assistant"
      {...(isOverPage && { role: 'dialog', 'aria-modal': true })}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          closeAssistant();
        }
      }}
      className={cn(
        'fixed flex flex-col bg-background',
        isOverPage
          ? 'inset-x-0 top-0 z-50 h-dvh animate-side pt-[env(safe-area-inset-top,0px)]'
          : 'top-16 right-0 bottom-0 z-30 w-[28rem] animate-side border-l',
      )}
    >
      <AssistantPanel close={closeAssistant} isPlanning={page === 'plan' || page === 'trip'} />
    </section>
  );
}
