import { lookup as real } from 'node:dns';
import { promisify } from 'node:util';

const NAMES = /^(host\.docker\.internal|localhost)$/;
export const lookup = async (name: string, options: any) => {
  if (NAMES.test(name)) {
    const found = { address: '127.0.0.1', family: 4 };
    return options?.all ? [found] : found;
  }

  return (promisify(real) as any)(name, options);
};
