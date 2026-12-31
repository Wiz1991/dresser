import { DurableObject } from 'cloudflare:workers';
import { type Question, read } from '@komoda/documents/readers.ts';
import { matchClothColour } from '@komoda/garment-images/cloth-colour.ts';
import { readCodes } from '@komoda/garment-images/codes.ts';
import { measureGarmentColour } from '@komoda/garment-images/colour.ts';
import { cutOut } from '@komoda/garment-images/cutout/cut-out.ts';
import { makeLoneGarment } from '@komoda/garment-images/lone-garment.ts';
import { cutFromPlainBackground } from '@komoda/garment-images/plain-ground.ts';
import { preparePicture } from '@komoda/garment-images/prepare-picture.ts';
import { addSoftShadow } from '@komoda/garment-images/soft-shadow.ts';
import { makeTile } from '@komoda/garment-images/tile-picture.ts';
import { receiveFile, type SentFile } from './large-file.ts';
import { answerOldServer } from './old-protocol.ts';

export class ImageProcessor extends DurableObject {
  fetch(request: Request) {
    return answerOldServer(this, request);
  }

  async addSoftShadow(garment: SentFile) {
    return addSoftShadow(await receiveFile(garment));
  }

  async cutFromPlainBackground(picture: SentFile) {
    return cutFromPlainBackground(await receiveFile(picture));
  }

  async cutOut(photo: SentFile, options: { isQuick?: boolean }) {
    return cutOut(await receiveFile(photo), options);
  }

  async makeLoneGarment(picture: SentFile, width: number) {
    return makeLoneGarment(await receiveFile(picture), width);
  }

  async makeTile(picture: SentFile, width: number) {
    return makeTile(await receiveFile(picture), width);
  }

  async matchClothColour(real: SentFile, made: SentFile) {
    return matchClothColour(await receiveFile(real), await receiveFile(made));
  }

  async measureGarmentColour(cutout: SentFile) {
    return measureGarmentColour(await receiveFile(cutout));
  }

  async preparePicture(picture: SentFile, max: number) {
    return preparePicture(await receiveFile(picture), max);
  }

  async readCodes(photo: SentFile, budgetMs?: number) {
    return readCodes(await receiveFile(photo), budgetMs);
  }

  async readDocument({ args, ...question }: Question) {
    const received = args.map(arg =>
      arg instanceof ReadableStream ? receiveFile(arg).then(file => new Uint8Array(file)) : arg,
    );

    return read({ ...question, args: await Promise.all(received) });
  }
}
