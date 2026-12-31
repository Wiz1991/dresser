import { Jobs } from '../jobs/jobs.ts';

const { schedule } = Jobs.prototype;

export function holdUntilOpen(isOpen: boolean) {
  Jobs.prototype.schedule = isOpen ? schedule : () => {};
}
