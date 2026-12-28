import type { Art, GarmentType } from '../../../../domain/types.ts';

export interface Kit {
  art: Art & { type: GarmentType };
  id: string;
  colour: string;
  secondColour: string;
  lightness: number;
  highlight: number;
  shadow: number;
  ink: string;
  glow: string;
  weave: string;
  sheen: number;
  tone: (amount: number) => string;
  random: () => number;
  weaveTurns: Map<string, string>;
}

export interface Panel {
  path: string;
  turn?: number | false;
  middle?: number;
  tone?: number;
  fill?: string;
  under?: string;
  flat?: boolean;
}

export type Fold = [
  startX: number,
  startY: number,
  bendX: number,
  bendY: number,
  endX: number,
  endY: number,
  width: number,
];

export interface Layer {
  behind?: string;
  panels: Panel[];
  folds?: Fold[];
  bands?: string;
  trim?: string;
  seams?: string;
  stitches?: string;
  thread?: string;
  over?: string;
  shine?: string;
  ground?: string;
  flush?: boolean;
  twin?: boolean;
  again?: [x: number, y: number];
}
