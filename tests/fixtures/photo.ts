import sharp from 'sharp';

export const aPhoto = (background = '#26304f') =>
  sharp({ create: { width: 400, height: 500, channels: 3, background } })
    .jpeg()
    .toBuffer();
