export const getPictureName = (id: string) => ({ 'data-picture': id });

let lastTapped: Element | null = null;

export function watchPictures() {
  addEventListener(
    'click',
    ({ target }) => {
      lastTapped = target instanceof Element ? target : null;
    },
    { capture: true, passive: true },
  );
}

const isSeen = (element: Element) => {
  const { top, bottom, width } = element.getBoundingClientRect();
  return width > 0 && bottom > 0 && top < innerHeight;
};

const measureArea = (element: Element) => {
  const { width, height } = element.getBoundingClientRect();
  return width * height;
};

export function findPicture(id: string): HTMLElement | undefined {
  const all = [...document.querySelectorAll<HTMLElement>(`[data-picture="${CSS.escape(id)}"]`)];
  const seen = all
    .filter(picture => isSeen(picture) && !picture.closest('[data-leaving]'))
    .sort((one, other) => measureArea(other) - measureArea(one));
  const isTapped = (picture: Element) =>
    !!lastTapped &&
    (picture.contains(lastTapped) || !!lastTapped.closest('a, button')?.contains(picture));

  return seen.find(isTapped) ?? seen.find(picture => picture.closest('[role=dialog]')) ?? seen[0];
}

function findUndrawnBox(picture: HTMLElement) {
  let box: HTMLElement | null = picture;

  while (box && getComputedStyle(box).contentVisibility !== 'auto') {
    box = box.parentElement;
  }

  return box;
}

export function namePicture(picture: HTMLElement) {
  const undrawn = findUndrawnBox(picture);
  undrawn?.style.setProperty('content-visibility', 'visible');
  picture.style.setProperty('view-transition-name', 'picture');

  return () => {
    undrawn?.style.removeProperty('content-visibility');
    picture.style.removeProperty('view-transition-name');
  };
}
