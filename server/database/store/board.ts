import type { LookBoard, SavedLook } from '../../../domain/types.ts';
import { isSwitchedOff } from '../../server-settings.ts';
import type { Store } from './store.ts';

const BOARD = 'style:board';

export interface KeptPin extends SavedLook {
  image: string;
}

export interface KeptBoard extends Omit<LookBoard, 'looks'> {
  since: number;
  pins: KeptPin[];
  loves: string[];
  refused: string[];
  learned: boolean;
}

export const getStoredBoard = (store: Store) => store.getValue<KeptBoard>(BOARD);
export const storeBoard = (store: Store, board: KeptBoard | null) => store.setValue(BOARD, board);

export function getBoard(store: Store): LookBoard | null {
  const board = getStoredBoard(store);
  if (!board || isSwitchedOff('pinterest')) {
    return null;
  }

  const { url, name, reading, checked, problem, pins } = board;

  return {
    url,
    name,
    reading,
    checked,
    problem,
    looks: pins
      .filter(pin => pin.pieces.length > 0)
      .map(({ image: _image, ...savedLook }) => savedLook),
  };
}
