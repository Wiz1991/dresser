import { Drawer } from '@base-ui/react/drawer';
import { XIcon } from 'lucide-react';
import {
  createContext,
  type FormEvent,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { cn } from '../../lib/cn.ts';
import { keepForExit } from '../../lib/motion/keep-for-exit.ts';
import { useBusy } from '../../lib/use-busy.ts';
import { Button } from './button.tsx';
import { IconButton } from './IconButton.tsx';

interface SheetProps {
  title: string;
  close: () => void;
  children: ReactNode;
  isWide?: boolean;
  /** What the button at the end does, or Enter. The sheet waits for it, closes when it gives something true and shows the error it throws. Without it there is no button. */
  onDo?: () => unknown;
  /** The word on that button. */
  action?: ReactNode;
  isDestructive?: boolean;
  /** It cannot be done yet. */
  isBlocked?: boolean;
  /** Enter is needed for something else, such as a search. */
  isEnterFree?: boolean;
  /** Before the buttons. */
  footer?: ReactNode;
}

/** Inside this a `Sheet` stands in the page, in the place it is given, so that what it is about stays in sight. */
export const SheetInPlace = createContext(false);

/** Under a finger the veil has become lighter, and the Drawer makes it dark again just before it closes. It goes on from what was seen. */
function keepVeil(element: HTMLElement) {
  const veil = element.querySelector<HTMLElement>('[data-slot=veil]');
  const sheet = element.querySelector<HTMLElement>('[data-slot=sheet]');
  const pulled = Number.parseFloat(
    sheet?.style.getPropertyValue('--drawer-swipe-movement-y') ?? '',
  );
  // over another sheet the veil does not follow the finger
  if (veil && sheet && pulled > 0 && !sheet.hasAttribute('data-nested')) {
    veil.style.opacity = String(Math.max(0, 1 - pulled / sheet.offsetHeight));
  }
}

function keepSheetForExit(element: HTMLElement | null) {
  const keep = keepForExit(element);
  return () => {
    if (element) {
      keepVeil(element);
    }
    keep();
  };
}

/** A dialog: centred on wide screens, on phones a sheet at the bottom that can be pulled down. */
export function Sheet({ title, close, isWide, ...content }: SheetProps) {
  const box = useRef<HTMLDivElement>(null);
  if (useContext(SheetInPlace)) {
    return (
      <InPageSheet title={title} close={close}>
        <SheetContent close={close} {...content} />
      </InPageSheet>
    );
  }
  return (
    <Drawer.Root
      open
      onOpenChange={(_, { reason, event, cancel }) => {
        // a message lies over the sheet, and Undo in it is no wish to close
        if (reason === 'outside-press' && (event.target as Element).closest('#toast')) {
          cancel();
        } else {
          close();
        }
      }}
    >
      <Drawer.Portal>
        <div ref={keepSheetForExit}>
          <Drawer.Backdrop
            forceRender
            data-slot="veil"
            className="fixed inset-0 z-50 animate-fade bg-black/50 opacity-[calc(1-var(--drawer-swipe-progress,0))]"
          />
          <Drawer.Viewport className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
            <Drawer.Popup
              ref={box}
              data-slot="sheet"
              {...(matchMedia('(min-width: 640px)').matches && { 'data-base-ui-swipe-ignore': '' })}
              // a field that asked for the focus keeps it; otherwise the sheet itself gets it, not its first button
              initialFocus={() => !box.current?.contains(document.activeElement) && box.current}
              className={cn(
                'relative flex max-h-[min(92dvh,calc(100dvh-3.75rem-env(safe-area-inset-top,0px)))] w-full flex-col overflow-hidden rounded-t-lg border bg-background outline-none',
                // `transform`, as the Drawer itself sets under the finger: with `translate` as well it would go twice as far
                'max-sm:transform-[translateY(var(--drawer-swipe-movement-y,0px))] max-sm:animate-sheet max-sm:transition-transform max-sm:duration-(--sheet-time) max-sm:ease-(--sheet) max-sm:data-swiping:duration-0',
                'sm:max-h-[92dvh] sm:w-[calc(100%-2rem)] sm:animate-pop sm:rounded-lg',
                isWide ? 'sm:max-w-4xl' : 'sm:max-w-lg',
              )}
            >
              <span
                aria-hidden="true"
                className="absolute top-1.5 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-input sm:hidden"
              />
              <Drawer.Title className="pt-5 pr-14 pb-4 pl-5 text-base leading-none">
                {title}
              </Drawer.Title>
              {/* only this scrolls, so that the title and the button to close stay in sight */}
              <div className="grid min-h-0 gap-5 overflow-y-auto overscroll-contain px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-5">
                <SheetContent close={close} {...content} />
              </div>
              <Drawer.Close
                aria-label="Close"
                // a finger slips a little while it presses, and the Drawer would take that for a pull and swallow the press
                data-base-ui-swipe-ignore=""
                className="absolute top-2 right-2 grid size-11 touch-none press place-items-center rounded-md text-muted-foreground hover:text-foreground"
              >
                <XIcon className="size-5" />
              </Drawer.Close>
            </Drawer.Popup>
          </Drawer.Viewport>
        </div>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/** The bar with the buttons at the bottom of a long sheet. It stays in sight. */
export const SHEET_FOOTER =
  'sticky -bottom-5 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 border-t bg-background px-5 py-3 max-sm:shadow-[0_3rem_0_var(--background)]';

/** The buttons at the end: a bar in a sheet, a plain row on the page. */
export const SheetFooter = ({ children }: { children: ReactNode }) => (
  <div
    data-base-ui-swipe-ignore=""
    className={useContext(SheetInPlace) ? 'flex justify-end gap-2' : SHEET_FOOTER}
  >
    {children}
  </div>
);

function SheetContent({
  close,
  children,
  onDo,
  action = 'Save',
  isDestructive,
  isBlocked,
  isEnterFree,
  footer,
}: Omit<SheetProps, 'title' | 'isWide'>) {
  const [isBusy, run] = useBusy();
  const [error, setError] = useState('');
  if (!onDo) {
    return children;
  }
  const finish = async () => {
    setError('');
    try {
      if (await run(async () => onDo())) {
        close();
      }
    } catch (problem) {
      setError((problem as Error).message);
    }
  };
  const Box = isEnterFree ? 'div' : 'form';
  return (
    <Box
      className="grid gap-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        // a sheet can lie over another one
        event.stopPropagation();
        void finish();
      }}
    >
      {children}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <SheetFooter>
        {footer}
        <Button variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button
          type={isEnterFree ? 'button' : 'submit'}
          variant={isDestructive ? 'destructive' : 'default'}
          disabled={isBlocked || isBusy}
          onClick={isEnterFree ? finish : undefined}
        >
          {action}
        </Button>
      </SheetFooter>
    </Box>
  );
}

function InPageSheet({ title, close, children }: SheetProps) {
  const box = useRef<HTMLElement>(null);
  const opener = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    return () => opener.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      ref={box}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={event => event.key === 'Escape' && close()}
      className="grid animate-fade gap-4 outline-none"
    >
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="text-base">{title}</h2>
        <IconButton icon="close" label="Close" className="-mr-2.5" onClick={close} />
      </div>
      {children}
    </section>
  );
}
