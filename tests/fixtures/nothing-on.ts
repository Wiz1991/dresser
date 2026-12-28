import { type StartOptions, startDresser } from './dresser.ts';
import { SAMPLE } from './sample-clothes.ts';

export const CLOTHES = {
  ...SAMPLE,
  stripedTee: 's3',
  cableJumper: 's8',
} as const;

export async function startWithNothingOn(options: StartOptions = {}) {
  const dresser = await startDresser({ sample: true, ...options });
  dresser.server.store.setValue('day', null);
  return dresser;
}
