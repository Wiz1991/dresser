import { SAMPLE } from '../../fixtures/sample-clothes.ts';

export const CLOTHES = {
  ...SAMPLE,
  stripedTee: 's3',
  rollNeck: 's6',
  cableJumper: 's8',
  waffleJumper: 's9',
  hoodie: 's10',
} as const;

export const SWEATPANTS = 'Loopback sweatpants';
export const OLD_TEE = 'Old washed tee';

export const OFFICE_DAY = 'sample-p1';
export const LISBON_TRIP = 'sample-t1';
