import sharp from 'sharp';

export const aPhoto = (background = '#26304f') =>
  sharp({ create: { width: 400, height: 500, channels: 3, background } })
    .jpeg()
    .toBuffer();

export const shirtPhoto = (fill = '#26304f') =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1100"><rect width="900" height="1100" fill="#d9d5cc"/><path d="M300 200 L600 200 L800 380 L710 470 L640 410 L640 900 L260 900 L260 410 L190 470 L100 380Z" fill="${fill}"/></svg>`,
    ),
  )
    .jpeg()
    .toBuffer();
