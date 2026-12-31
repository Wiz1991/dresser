import { type AskImages, setImages } from '@komoda/pictures/cloudflare-images.ts';
import { workOnPicture } from './work-on-picture.ts';

const ask: AskImages = (file, steps, output) => workOnPicture(Buffer.from(file), steps, output);
setImages(ask);
