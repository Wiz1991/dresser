import type { BodyPhoto, TryOn } from '../types.ts';

export const STUDIO_POSES = ['relaxed', 'pocket', 'walking', 'turned'] as const;
export type StudioPose = (typeof STUDIO_POSES)[number];

export const isStudioPhoto = (tryOn: TryOn) => !tryOn.product && !tryOn.ids.length;

export const getChosenStudioPhoto = (photos: BodyPhoto[]): BodyPhoto | undefined =>
  photos.find(photo => photo.kind === 'studio');
