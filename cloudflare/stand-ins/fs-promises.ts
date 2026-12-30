export * from 'node:fs/promises';

const TEMPORARY_SPACE = 80 * 1024 ** 2;

export const statfs = async () => ({ bavail: TEMPORARY_SPACE, bsize: 1 });
