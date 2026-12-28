import { create } from 'zustand';
import { createTabStorage, readStored, writeStored } from '../../../lib/stored.ts';

interface Papers {
  files: File[];
  text: string;
}

const STORAGE_KEY = 'dresser.receipt';
const MOST_FILES = 12;

export const PAPER_TYPES =
  'image/jpeg,image/png,image/webp,application/pdf,message/rfc822,.eml,.pdf';

export const usePapers = create<Papers>(() => ({
  files: [],
  text: readStored(STORAGE_KEY, createTabStorage) ?? '',
}));

export function changePapers(changes: Partial<Papers>) {
  usePapers.setState(changes);
  writeStored(STORAGE_KEY, usePapers.getState().text, createTabStorage);
}

export const isPaper = (file: File) =>
  /pdf|rfc822/.test(file.type) || /\.(pdf|eml)$/i.test(file.name);

export const addPapers = (files: File[]) =>
  changePapers({ files: [...usePapers.getState().files, ...files].slice(0, MOST_FILES) });
