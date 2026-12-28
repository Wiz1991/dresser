import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import { rateLimit } from '../../http/route-options.ts';
import type { MachineKind } from './machine.ts';

const Query = z.object({ of: z.enum(['machine', 'dryer']).default('machine') });
/** With `?of=dryer` every route is about the dryer beside the washing machine. */
export const getMachineKind = ({ query }: { query: unknown }): MachineKind =>
  Query.parse(query ?? {}).of;

/** For routes that ask a model or start a reading. */
export const SLOW_ROUTE = rateLimit(20, 10);

export const createNoMachineError = () => new AppError(409, 'no_machine', 'Add the machine first');
