import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '../..');

export const PACKAGE_FILE = join(ROOT, 'package.json');
export const MIGRATIONS_DIR = join(import.meta.dirname, 'migrations');
export const getDataDir = () => process.env.DATA_DIR ?? join(ROOT, 'data');
export const getModelsDir = () => process.env.MODELS_DIR ?? join(getDataDir(), 'models');
export const getWebDir = () => process.env.WEB_DIR ?? join(ROOT, 'apps/web/dist');
