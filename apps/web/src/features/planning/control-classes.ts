export const EDGE_MENU_BUTTON = '-mr-3 pointer-fine:-mr-2';
export const TALL_FIELD = 'h-11! pointer-fine:h-10!';
export const TICK_BOX = 'relative size-5 after:absolute after:-inset-[13px]';

export const getNoteClass = (isUrgent: boolean) =>
  `block text-[13px] ${isUrgent ? 'text-destructive' : 'text-muted-foreground'}`;
