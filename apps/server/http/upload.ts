import type { MultipartFile } from '@fastify/multipart';
import { AppError } from '@komoda/domain/app-error.ts';

export const MEGABYTE = 1024 * 1024;

export const createTooBigError = (limit: number) =>
  new AppError(
    413,
    'too_big',
    `This file is too big. The limit is ${Math.round(limit / MEGABYTE)} MB.`,
  );

const isTooBig = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'FST_REQ_FILE_TOO_LARGE';

export async function readUpload(file: MultipartFile, limit: number) {
  try {
    return await file.toBuffer();
  } catch (error) {
    throw isTooBig(error) ? createTooBigError(limit) : error;
  }
}
