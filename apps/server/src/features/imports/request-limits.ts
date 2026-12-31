import { rateLimit } from '../../http/route-options.ts';

export const LIMITED = rateLimit(60);
export const STRICTLY_LIMITED = rateLimit(10);
