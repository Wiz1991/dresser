import { watch } from './watch.ts';

interface Env {
  ADDRESS: string;
}

export default {
  scheduled: (_: ScheduledController, { ADDRESS }: Env) => watch(ADDRESS),
};
