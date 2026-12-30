import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Analytics } from './analytics/analytics.ts';
import type { Secrets } from './database/secrets.ts';
import type { SentChange } from './database/sent-change.ts';
import type { Store } from './database/store/store.ts';
import type { Auth } from './features/session/auth.ts';
import type { People } from './features/session/people.ts';
import type { Jobs } from './jobs/jobs.ts';
import type { Media } from './storage/media.ts';

export interface AppContext {
  app: FastifyInstance;
  store: Store;
  jobs: Jobs;
  media: Media;
  secrets: Secrets;
  dir: string;
  log: FastifyInstance['log'];
  people: People;
  auth: Auth;
  analytics: Analytics;
}

export type FeatureModule = (context: AppContext) => void | Promise<void>;

declare module 'fastify' {
  interface FastifyRequest {
    me: string | null;
    role: 'owner' | 'tablet' | null;
    wall?: string;
    change?: SentChange;
  }

  interface FastifyContextConfig {
    open?: boolean;
    tablet?: boolean;
    byKey?: boolean;
    fromBeacon?: boolean;
    beforeAgreeing?: boolean;
  }
}

export type Req = FastifyRequest;
