import { Component, type ComponentPropsWithoutRef, createRef, type ReactNode } from 'react';
import { canMove, makeGhost } from './keep-for-exit.ts';
import { fadeIn, getSpring, isCalm } from './play.ts';

interface Noted {
  rect: DOMRect;
  isPath?: boolean;
}

type Kind = 'list' | 'reveal' | 'passing';

interface Changing {
  kind: Kind;
  isText?: boolean;
  old: HTMLElement[];
}

const STAYS_IN_SIGHT = '.sticky, .fixed';
const FEW = 2;
const FEW_ROWS = 8;
const TO_SIDE = 25;
const FADE = 200;
const AFTER_RESIZE = 300;

const places = new Map<Element, Noted>();
const changing = new Map<HTMLElement, Changing>();

let width = innerWidth;
let resizedAt = Number.NEGATIVE_INFINITY;

addEventListener(
  'resize',
  () => {
    if (innerWidth !== width) {
      width = innerWidth;
      resizedAt = performance.now();
    }
  },
  { capture: true },
);

const isSheet = (element: Element) => element.matches('[data-slot=sheet]');

const getChildren = (box: Element) =>
  ([...box.children] as HTMLElement[]).filter(child => !('leaving' in child.dataset));

function note(element: Element, isPath = false) {
  const rect = places.get(element)?.rect ?? element.getBoundingClientRect();
  places.set(element, { rect, isPath: isPath || places.get(element)?.isPath });
}

function noteParts(element: Element) {
  const hasFixedPart = !!element.querySelector(STAYS_IN_SIGHT);
  note(element, hasFixedPart);

  if (hasFixedPart) {
    [...element.children].forEach(noteParts);
  }
}

function noteBeforeChange(box: HTMLElement, kind: Kind, isText?: boolean) {
  if (!canMove() || performance.now() - resizedAt < AFTER_RESIZE) {
    return;
  }
  if (!changing.size) {
    queueMicrotask(showChange);
  }

  const old = getChildren(box);
  changing.set(box, { kind, isText, old });
  note(box);

  old.forEach(child => {
    note(child);
  });

  for (let inner: Element = box; !isSheet(inner); ) {
    const outer = inner.parentElement;
    if (!outer || outer === document.body || places.get(outer)?.isPath) {
      break;
    }

    note(outer, true);

    for (const child of outer.children) {
      if (child !== inner) {
        noteParts(child);
      }
    }

    inner = outer;
  }
}

function isOtherList(old: HTMLElement[], now: HTMLElement[]) {
  const stored = old.filter(child => child.isConnected);
  const isSameOrder = now.filter(child => old.includes(child)).every((c, i) => c === stored[i]);
  const sides = new Set(now.map(child => Math.round(child.offsetLeft)));
  if (sides.size < 2) {
    return !isSameOrder && now.length > FEW_ROWS;
  }

  const [gone, come] = [old.length - stored.length, now.length - stored.length];
  return !isSameOrder || gone > FEW || come > FEW || (gone > 0 && come > 0);
}

function putBack(box: HTMLElement, element: HTMLElement, from: DOMRect, corner: DOMRect) {
  for (const animation of element.getAnimations()) {
    animation.cancel();
  }

  makeGhost(element);

  if (getComputedStyle(box).position === 'static') {
    box.style.position = 'relative';
  }

  Object.assign(element.style, {
    position: 'absolute',
    margin: '0',
    left: `${from.x - corner.x - box.clientLeft}px`,
    top: `${from.y - corner.y - box.clientTop}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    contentVisibility: 'visible',
    zIndex: '1',
  });

  box.prepend(element);
  const remove = () => element.remove();

  element
    .animate({ opacity: [1, 0] }, { duration: FADE, fill: 'forwards' })
    .finished.then(remove, remove);
}

const slide = (element: Element, x: number, y: number) =>
  element.animate(
    { transform: [`translate(${x}px, ${y}px)`, 'translate(0, 0)'] },
    { ...getSpring('move'), composite: 'add' },
  );

function showChange() {
  const before = new Map(places);
  const boxes = [...changing].filter(([box]) => box.isConnected);
  places.clear();
  changing.clear();

  if (!canMove()) {
    return;
  }

  const after = new Map(
    [...before.keys()].filter(e => e.isConnected).map(e => [e, e.getBoundingClientRect()] as const),
  );

  const isInSight = (element: Element) =>
    [before.get(element)?.rect, after.get(element)].some(
      rect => rect && rect.bottom > 0 && rect.top < innerHeight,
    );

  const changes = boxes.map(([box, { old, ...change }]) => {
    const now = getChildren(box);

    return {
      ...change,
      box,
      now,
      come: now.filter(child => !old.includes(child)),
      gone: old.filter(child => !child.isConnected && isInSight(child)),
      isOther: change.kind === 'list' && isOtherList(old, now),
    };
  });

  const others = new Set<Element>(changes.flatMap(({ isOther, now }) => (isOther ? now : [])));

  const getWay = (element: Element) => {
    const [from, to] = [before.get(element)!.rect, after.get(element)!];
    return { x: from.x - to.x, y: from.y - to.y };
  };

  const moves = [...after.keys()].flatMap(element => {
    if (before.get(element)!.isPath || isSheet(element) || others.has(element)) {
      return [];
    }

    let outer = element.parentElement;

    while (outer && !(after.has(outer) && (isSheet(outer) || !before.get(outer)!.isPath))) {
      outer = outer.parentElement;
    }

    const [own, brought] = [getWay(element), outer ? getWay(outer) : { x: 0, y: 0 }];
    const [x, y] = [own.x - brought.x, own.y - brought.y];
    return Math.hypot(x, y) >= 0.5 && isInSight(element) ? [{ element, x, y }] : [];
  });

  for (const { box, kind, isText, now, come, gone, isOther } of changes) {
    const [from, to] = [before.get(box)!.rect, after.get(box)!];

    for (const child of gone) {
      putBack(box, child, before.get(child)!.rect, from);
    }

    if (kind === 'passing' && gone[0] && come[0]) {
      const isForward = Number(come[0].dataset.position) > Number(gone[0].dataset.position);
      const side = isCalm() ? 0 : TO_SIDE * (isForward ? 1 : -1);
      gone[0].animate({ transform: ['none', `translateX(${-side}%)`] }, getSpring('page'));

      come[0].animate(
        { opacity: [0, 1], transform: [`translateX(${side}%)`, 'none'] },
        getSpring('page'),
      );

      continue;
    }

    if (kind === 'list' || isText || !gone.length) {
      (isOther ? now : come).forEach(child => fadeIn(child));
    }

    if (kind === 'reveal' && from.height !== to.height && !isCalm()) {
      const cut = (below: number) => `inset(-9999px -100vmax ${below}px)`;
      box.animate({ clipPath: [cut(to.height - from.height), cut(0)] }, getSpring('move'));
    }
  }

  if (!isCalm()) {
    for (const { element, x, y } of moves) {
      slide(element, x, y);
    }
  }
}

type MovingProps = ComponentPropsWithoutRef<'div'> & {
  as?: 'div' | 'ul';
  kind?: Kind;
  isText?: boolean;
};

class Moving extends Component<MovingProps> {
  box = createRef<HTMLDivElement>();

  getSnapshotBeforeUpdate() {
    noteBeforeChange(this.box.current!, this.props.kind ?? 'list', this.props.isText);
    return null;
  }

  componentDidUpdate() {}

  render() {
    const { as: Box = 'div', kind, isText, ...props } = this.props;
    return <Box {...(props as object)} ref={this.box as never} />;
  }
}

export const MovingList = (props: ComponentPropsWithoutRef<'ul'>) => (
  <Moving as="ul" {...(props as ComponentPropsWithoutRef<'div'>)} />
);

export const MovingGrid = (props: ComponentPropsWithoutRef<'div'>) => <Moving {...props} />;

interface RevealProps {
  children: ReactNode;
  className?: string;
  isText?: boolean;
}

export const Reveal = (props: RevealProps) => <Moving kind="reveal" {...props} />;

export const Passing = ({ position, children }: { position: number; children: ReactNode }) => (
  <Moving kind="passing">
    <div key={position} data-position={position}>
      {children}
    </div>
  </Moving>
);
