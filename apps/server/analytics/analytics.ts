import { type EventMessage, PostHog } from 'posthog-node';
import type { AppContext } from '../context.ts';
import { findCurrentUserId } from '../current-user.ts';
import type { Store } from '../database/store/store.ts';
import { readVersion } from '../version.ts';
import { getAnalyticsAccess } from './analytics-access.ts';
import { removePrivateDetails } from './private-details.ts';

const LONGEST_STOP = 3000;
const UNNAMED = { distinctId: 'server', options: { process_person_profile: false } };

type Properties = Record<string, string | number | boolean | null | undefined>;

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
      beforeSend: event => event && removePrivateDetails(event),
    });

    this.#client.on('error', error => log.warn({ err: String(error) }, 'analytics not sent'));
  }

  get isWanted() {
    return !!findCurrentUserId() && this.store.getSettings().shareUsage;
  }

  capture(event: string, properties: Properties = {}) {
    if (this.#client && this.isWanted) {
      this.#client.capture({ ...this.#getSender(), event, properties: this.#complete(properties) });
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
