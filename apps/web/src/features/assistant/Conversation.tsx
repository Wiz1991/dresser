import { ArrowDown, LoaderCircle } from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/button.tsx';
import { isCalm } from '../../lib/motion/play.ts';

const TOP_MARGIN = 20;
const NEAR_END = 48;

function followAnswer(box: HTMLElement) {
  const question = [...box.querySelectorAll<HTMLElement>('[data-mine]')].at(-1);
  const end = box.scrollHeight - box.clientHeight;
  const top = question ? question.offsetTop - TOP_MARGIN : Infinity;
  box.scrollTo({ top: Math.min(end, top), behavior: 'auto' });
}

const scrollToEnd = (box: HTMLElement) =>
  box.scrollTo({
    top: box.scrollHeight - box.clientHeight,
    behavior: isCalm() ? 'auto' : 'smooth',
  });

function useFollowing(ownCount: number) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const isFollowing = useRef(true);

  useLayoutEffect(() => {
    isFollowing.current = true;

    if (box.current) {
      followAnswer(box.current);
    }
  }, [ownCount]);

  useEffect(() => {
    let nextFrame = 0;

    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(nextFrame);

      nextFrame = requestAnimationFrame(() => {
        if (isFollowing.current && box.current) {
          followAnswer(box.current);
        }
      });
    });

    for (const { current: element } of [content, box]) {
      if (element) {
        observer.observe(element);
      }
    }

    return () => {
      cancelAnimationFrame(nextFrame);
      observer.disconnect();
    };
  }, []);

  const stopFollowing = () => {
    isFollowing.current = false;
  };

  return { box, content, stopFollowing };
}

interface ConversationProps {
  children: ReactNode;
  isBusy: boolean;
  ownCount: number;
}

export function Conversation({ children, isBusy, ownCount }: ConversationProps) {
  const { box, content, stopFollowing } = useFollowing(ownCount);
  const [isAway, setIsAway] = useState(false);

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={box}
        role="log"
        aria-label="Messages"
        aria-busy={isBusy}
        tabIndex={0}
        className="@container h-full overflow-y-auto overscroll-contain outline-offset-[-2px]"
        onWheel={stopFollowing}
        onTouchMove={stopFollowing}
        onKeyDown={stopFollowing}
        onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) =>
          setIsAway(scrollHeight - scrollTop - clientHeight > NEAR_END)
        }
      >
        <div ref={content} className="relative grid gap-6 px-4 py-5">
          {children}
        </div>
      </div>
      {isAway && (
        <Button
          variant="outline"
          size="icon"
          aria-label="Newest"
          title="Newest"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-background dark:bg-background"
          onClick={() => box.current && scrollToEnd(box.current)}
        >
          <ArrowDown size={18} strokeWidth={1.5} />
        </Button>
      )}
    </div>
  );
}

export const WorkingStep = ({ children }: { children: ReactNode }) => (
  <p className="flex min-h-6 items-center gap-2 text-sm text-muted-foreground" role="status">
    <LoaderCircle
      size={16}
      strokeWidth={1.5}
      className="shrink-0 animate-spin"
      aria-hidden="true"
    />
    {children}
  </p>
);
