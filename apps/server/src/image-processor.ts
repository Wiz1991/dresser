import { env } from 'cloudflare:workers';
import type { Question } from '@komoda/documents/readers.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { sendFile } from '@komoda/image-processor/large-file.ts';
import pLimit from 'p-limit';
import { cleanMessage } from './analytics/private-details.ts';

const PROCESSORS = 8;
const CUT_OUTS_AT_ONCE = 6;

type Processor = ReturnType<Cloudflare.Env['IMAGE_PROCESSOR']['getByName']>;
type Work<Result> = (processor: Processor) => Promise<Result>;

const free = Array.from({ length: PROCESSORS }, (_, place) => `processor-${place}`);
const oneEach = pLimit(PROCESSORS);
const cutOutsAtOnce = pLimit(CUT_OUTS_AT_ONCE);

const ask = <Result>(work: Work<Result>) =>
  oneEach(async () => {
    const name = free.shift()!;

    try {
      return await askTwice(name, work);
    } finally {
      free.unshift(name);
    }
  });

async function askTwice<Result>(name: string, work: Work<Result>): Promise<Result> {
  try {
    return await work(env.IMAGE_PROCESSOR.getByName(name));
  } catch (error) {
    if (isAnswer(error)) {
      throw new AppError(error.status, error.code, error.message);
    }

    console.warn({ message: 'picture work is tried again', err: cleanMessage(String(error)) });
    return work(env.IMAGE_PROCESSOR.getByName(name));
  }
}

const isAnswer = (error: unknown): error is AppError =>
  typeof (error as Partial<AppError> | null)?.status === 'number';

const toBuffer = ({ buffer, byteOffset, length }: Uint8Array) =>
  Buffer.from(buffer, byteOffset, length);

const askForPicture = async (work: Work<Uint8Array>) => toBuffer(await ask(work));

export const addSoftShadow = (garment: Buffer) =>
  askForPicture(processor => processor.addSoftShadow(sendFile(garment)));

export const cutFromPlainBackground = (picture: Buffer) =>
  askForPicture(processor => processor.cutFromPlainBackground(sendFile(picture)));

export const cutOut = (photo: Buffer, options: { isQuick?: boolean } = {}) =>
  cutOutsAtOnce(async () => {
    const made = await ask(processor => processor.cutOut(sendFile(photo), options));
    return { ...made, image: toBuffer(made.image) };
  });

export const makeLoneGarment = (picture: Buffer, width: number) =>
  askForPicture(processor => processor.makeLoneGarment(sendFile(picture), width));

export const makeTile = (picture: Buffer, width: number) =>
  askForPicture(processor => processor.makeTile(sendFile(picture), width));

export async function matchClothColour(real: Buffer, made: Buffer) {
  const matched = await ask(processor =>
    processor.matchClothColour(sendFile(real), sendFile(made)),
  );

  return matched && { ...matched, image: toBuffer(matched.image) };
}

export const measureGarmentColour = (cutout: Buffer) =>
  ask(processor => processor.measureGarmentColour(sendFile(cutout)));

export async function preparePicture(picture: Buffer, max: number) {
  const prepared = await ask(processor => processor.preparePicture(sendFile(picture), max));
  return { ...prepared, data: toBuffer(prepared.data) };
}

export const readCodes = (photo: Buffer, budgetMs?: number) =>
  ask(processor => processor.readCodes(sendFile(photo), budgetMs));

export const readDocument = ({ args, ...question }: Question) =>
  ask(processor =>
    processor.readDocument({
      ...question,
      args: args.map(arg => (arg instanceof Uint8Array ? sendFile(arg) : arg)),
    }),
  );
