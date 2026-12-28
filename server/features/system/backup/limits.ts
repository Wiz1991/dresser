import { AppError } from '../../../../domain/app-error.ts';

export const MB = 2 ** 20;

export const LIMITS = {
  zip: 8192 * MB,
  entries: 60_000,
  json: 128 * MB,
  csv: 64 * MB,
  picture: 48 * MB,
};

export const DATA_FILE = 'dresser.json';
export const CSV_FILE = 'items.csv';
export const README_FILE = 'README.txt';
export const PICTURES_FOLDER = 'pictures/';

export const createNoSpaceError = () =>
  new AppError(
    507,
    'no_space',
    'There is not enough free space on the server for this backup. Nothing was changed.',
  );
