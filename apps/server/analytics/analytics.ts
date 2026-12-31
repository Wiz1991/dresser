import { type EventMessage, PostHog } from 'posthog-node';
import type { AppContext } from '../context.ts';
import { findCurrentUserId } from '../current-user.ts';
import type { Store } from '../database/store/store.ts';
import { getPlan } from '../features/session/plan.ts';
import { readVersion } from '../version.ts';
import { getAnalyticsAccess } from './analytics-access.ts';
import { removePrivateDetails } from './private-details.ts';

const LONGEST_STOP = 3000;
const SENT_AFTER = 1000;
const UNNAMED = { distinctId: 'server', options: { process_person_profile: false } };

export type Properties = Record<string, string | number | boolean | string[] | null | undefined>;

export class Analytics {
  #client?: PostHog;
  store: Store;
  version = readVersion();

  constructor(store: Store, log: AppContext['log']) {
    this.store = store;
    const access = getAnalyticsAccess();
    if (!access) {
      return;
    }

    this.#client = new PostHog(access.key, {
      host: access.host,
      flushInterval: SENT_AFTER,
      beforeSend: event => event && removePrivateDetails(event),
    });

    this.#client.on('error', error => log.warn({ err: String(error) }, 'analytics not sent'));
    store.on('used up', (use: string) => this.capture('limit reached', { use }));
  }

  get isWanted() {
    return !!this.#client && !!findCurrentUserId() && this.store.getSettings().shareUsage;
  }

  capture(event: string, properties: Properties = {}) {
    if (this.isWanted) {
      const plan = getPlan(this.store) ?? undefined;

      this.#client!.capture({
        ...this.#getSender(),
        event,
        properties: this.#complete({ plan, ...properties }),
      });
    }
  }

  captureLeaving() {
    this.#client?.capture({
      ...UNNAMED,
      event: 'account deleted',
      properties: this.#complete({}),
    });
  }

  captureAi(properties: Properties) {
    this.#client?.captureAi({
      ...this.#getSender(),
      event: '$ai_generation',
      properties: this.#complete(properties),
    });
  }

  captureError(error: unknown, properties: Properties = {}) {
    this.#client?.captureException(error, {
      ...this.#getSender(),
      properties: this.#complete(properties),
    });
  }

  async stop() {
    await this.#client?.shutdown(LONGEST_STOP).catch(() => {});
  }

  #getSender(): Pick<EventMessage, 'distinctId' | 'options'> {
    return this.isWanted ? { distinctId: findCurrentUserId()! } : UNNAMED;
  }

  #complete = (properties: Properties) => ({ ...properties, version: this.version, app: 'komoda' });
}
