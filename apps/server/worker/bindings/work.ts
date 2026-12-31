export const WORK = {
  cutout: async (question: any) =>
    (await import('../../features/capture/cutout/helper-process.ts')).answer(question),
  reader: async (question: any) => (await import('../stand-ins/read-here.ts')).readHere(question),
  preparePicture: async (picture: Buffer, max: number) =>
    (await import('../../storage/prepare-picture.ts')).preparePicture(picture, max),
  readCodes: async (photo: Buffer, budget?: number) =>
    (await import('../../features/capture/codes.ts')).readCodes(photo, budget),
  measureGarmentColour: async (cutout: Buffer) =>
    (await import('../../features/capture/colour.ts')).measureGarmentColour(cutout),
  makeTile: async (picture: Buffer, width: number) =>
    (await import('../../features/pictures/tile-picture.ts')).makeTile(picture, width),
  makeLoneGarment: async (picture: Buffer, width: number) =>
    (await import('../../features/pictures/lone-garment.ts')).makeLoneGarment(picture, width),
  matchClothColour: async (real: Buffer, made: Buffer) =>
    (await import('../../features/pictures/cloth-colour.ts')).matchClothColour(real, made),
  addSoftShadow: async (garment: Buffer) =>
    (await import('../../features/pictures/soft-shadow.ts')).addSoftShadow(garment),
  cutFromPlainBackground: async (picture: Buffer) =>
    (await import('../../features/pictures/plain-ground.ts')).cutFromPlainBackground(picture),
};

export type Work = keyof typeof WORK;
