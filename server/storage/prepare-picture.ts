import sharp from 'sharp';
import { AppError } from '../../domain/app-error.ts';

const FORMATS = ['jpeg', 'png', 'webp', 'avif', 'heif', 'gif', 'tiff'];
const LIMITS = { limitInputPixels: 80e6 };
const createBadImageError = (message: string) => new AppError(415, 'bad_image', message);

export interface PreparedPicture {
  data: Buffer;
  mime: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
}

export async function preparePicture(input: Buffer, max: number): Promise<PreparedPicture> {
  const isTransparent = await checkPicture(input);
  const upright = sharp(input, LIMITS)
    .rotate()
    .resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true });
  const encoded = isTransparent
    ? upright.webp({ quality: 92, alphaQuality: 100 })
    : upright.jpeg({ quality: 92, mozjpeg: false, chromaSubsampling: '4:4:4' });

  try {
    const { data, info } = await encoded.toBuffer({ resolveWithObject: true });

    return {
      data,
      mime: isTransparent ? 'image/webp' : 'image/jpeg',
      width: info.width,
      height: info.height,
    };
  } catch {
    throw createBadImageError(
      'That picture is damaged or in a format this server cannot open. Try a JPEG.',
    );
  }
}

async function checkPicture(input: Buffer) {
  const { format, hasAlpha } = await readMetadata(input);
  if (!FORMATS.includes(format ?? '')) {
    throw createBadImageError('That kind of picture is not supported. JPEG, PNG and WebP work.');
  }

  return !!hasAlpha && !(await sharp(input).stats()).isOpaque;
}

async function readMetadata(input: Buffer) {
  try {
    return await sharp(input, LIMITS).metadata();
  } catch {
    throw createBadImageError(
      'That file is not a picture this app can read. JPEG, PNG and WebP work.',
    );
  }
}
