import { clsx } from 'clsx';
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type State } from '../../../../domain/types.ts';
import { markUnattended } from '../../lib/time-zone.ts';
import { useScreenAwake } from '../../lib/use-screen-awake.ts';
import { formatTimeOfDay } from '../../lib/words.ts';
import { HomeClothesSheet } from '../wardrobe/HomeClothesSheet.tsx';
import { summariseWeather } from '../weather/forecast.ts';
import { LaundryBlock } from './LaundryBlock.tsx';
import { NextPlan } from './NextPlan.tsx';
import { MINUTE } from './use-minute.ts';
import { useNight } from './use-night.ts';
import { useWall } from './use-wall.ts';
import { WallHeader } from './WallHeader.tsx';
import { WallMain } from './WallMain.tsx';

interface SafariDocument extends Document {
  webkitFullscreenElement?: Element | null;
}

interface SafariElement extends HTMLElement {
  webkitRequestFullscreen?: HTMLElement['requestFullscreen'];
}

const isInstalled = () =>
  matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ||
  !!(navigator as { standalone?: boolean }).standalone;

function enterFullScreen() {
  const page = document.documentElement as SafariElement;

  try {
    const request = page.requestFullscreen ?? page.webkitRequestFullscreen;
    Promise.resolve(request?.call(page, { navigationUI: 'hide' })).catch(() => {});
  } catch {}
}

function useFullScreen() {
  useEffect(() => {
    if (isInstalled()) {
      return;
    }

    const wall = document as SafariDocument;

    const enterOnTap = (event: Event) => {
      if ((event.target as Element).closest?.('a')) {
        return;
      }

      document.removeEventListener('click', enterOnTap);

      if (!wall.fullscreenElement && !wall.webkitFullscreenElement) {
        enterFullScreen();
      }
    };

    document.addEventListener('click', enterOnTap);

    return () => {
      document.removeEventListener('click', enterOnTap);

      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    };
  }, []);
}

const findAppScript = (page: Document) =>
  [...page.querySelectorAll('script[type=module][src]')]
    .map(script => script.getAttribute('src')!)
    .find(address => /\/assets\//.test(address));

async function fetchAppScript() {
  const answer = await fetch('/', { cache: 'no-store' });
  if (!answer.ok) {
    return undefined;
  }

  return findAppScript(new DOMParser().parseFromString(await answer.text(), 'text/html'));
}

function useNewVersion(isQuiet: () => boolean) {
  useEffect(() => {
    const current = findAppScript(document);
    if (!current) {
      return;
    }

    const check = async () => {
      if (!isQuiet() || document.hidden) {
        return;
      }

      try {
        const latest = await fetchAppScript();

        if (latest && latest !== current) {
          markUnattended();
          location.reload();
        }
      } catch {}
    };

    const timer = setInterval(check, 15 * MINUTE);
    return () => clearInterval(timer);
  }, []);
}

const TABLET = '(min-width: 40rem) and (min-height: 37.5rem)';

interface Room {
  isFit: boolean;
  isLandscape: boolean;
}

const measureRoom = (): Room => ({
  isFit: matchMedia(TABLET).matches,
  isLandscape: innerWidth > innerHeight,
});

function useRoom(): Room {
  const [room, setRoom] = useState(measureRoom);

  useEffect(() => {
    const update = () =>
      setRoom(before => {
        const next = measureRoom();
        const isSame = next.isFit === before.isFit && next.isLandscape === before.isLandscape;
        return isSame ? before : next;
      });

    addEventListener('resize', update);
    return () => removeEventListener('resize', update);
  }, []);

  return room;
}

const STEPS = [
  [0, 0],
  [3, 1],
  [5, 4],
  [2, 5],
  [-2, 4],
  [-5, 2],
  [-4, -2],
  [-1, -5],
  [3, -4],
  [5, -1],
];

function getPixelShift(now: number): CSSProperties {
  const [x, y] = STEPS[Math.floor(now / (3 * MINUTE)) % STEPS.length];
  return { transform: `translate(${x}px, ${y}px)` };
}

function NightScreen({ state, onWake }: { state: State; onWake: () => void }) {
  const weather = state.forecast && summariseWeather(state.forecast, state.now);

  return (
    <button
      type="button"
      aria-label={`${formatTimeOfDay(state.now)}. Wake the screen`}
      onClick={onWake}
      className="fixed inset-0 z-[70] grid size-full animate-fade [animation-duration:1s]! cursor-default place-items-center bg-black text-neutral-500"
    >
      <span className="grid justify-items-center gap-6" style={getPixelShift(state.now)}>
        <span className="text-[min(26vw,38vh)] leading-none tabular-nums">
          {formatTimeOfDay(state.now)}
        </span>
        {weather && (
          <span className="text-2xl sm:text-[32px]">
            {weather.temperature}, {weather.word.toLowerCase()}
          </span>
        )}
      </span>
    </button>
  );
}

function useTopOffset() {
  const box = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);

  useLayoutEffect(() => {
    if (box.current) {
      setOffset(box.current.getBoundingClientRect().top + scrollY);
    }
  });

  return { box, offset };
}

export function WallScreen() {
  const wall = useWall();
  const { state, view, open, suggestion } = wall;
  const { isFit, isLandscape } = useRoom();
  const { box, offset } = useTopOffset();
  const night = useNight({ now: state.now, minute: wall.minute, startOver: wall.startOver });
  useScreenAwake();
  useFullScreen();
  useNewVersion(() => night.isQuietFor(10 * MINUTE));

  if (night.isBlack) {
    return <NightScreen state={state} onWake={night.wake} />;
  }

  const isBeside = isFit && isLandscape;
  const header = <WallHeader wall={wall} isFit={isFit} isBeside={isBeside} />;
  const laundry = state.items.length > 0 && view.mode !== 'away' && (
    <LaundryBlock wall={wall} isBeside={isBeside} />
  );

  return (
    <div
      ref={box}
      className={isFit ? 'overflow-hidden' : ''}
      style={isFit ? { height: `calc(100dvh - ${offset}px)` } : { minHeight: '100dvh' }}
    >
      <div
        className={clsx(
          'flex p-4 sm:p-6',
          isBeside ? 'h-full gap-7' : ['flex-col gap-5', isFit ? 'h-full' : 'min-h-dvh'],
          night.isLate && '[&_img]:brightness-75 [--tile:var(--color-neutral-400)]',
        )}
        style={isFit ? getPixelShift(state.now) : undefined}
      >
        {!isBeside && header}
        <section
          aria-label="What to wear"
          className={clsx(
            'stage flex min-w-0 flex-1 flex-col gap-4',
            isFit ? 'min-h-0' : '-mx-4 px-4 sm:-mx-6 sm:px-6',
            isBeside ? '-my-8 -ml-8 py-7 pr-6 pl-8' : ['py-4', isFit && '-mx-8 px-8'],
          )}
        >
          <WallMain wall={wall} isFit={isFit} onDarken={night.darken} />
        </section>
        {isBeside ? (
          <aside className="flex w-[316px] shrink-0 flex-col justify-between gap-4">
            {header}
            {view.mode !== 'away' && <NextPlan coming={suggestion.coming} />}
            {laundry}
          </aside>
        ) : (
          laundry
        )}
        {open?.kind === 'home' && <HomeClothesSheet close={wall.close} />}
      </div>
    </div>
  );
}
