import { rateLimit } from '../../http/route-options.ts';

/** For requests that open pages or start work. */
export const LIMITED = rateLimit(60);
/** For requests that try a password. */
export const STRICTLY_LIMITED = rateLimit(10);
