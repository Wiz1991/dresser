import type * as Workers from '@cloudflare/workers-types';
import type { ImageProcessor } from '@komoda/image-processor/image-processor.ts';

interface Picture {
  transform(step: Workers.ImageTransform): Picture;
  output(options: Workers.ImageOutputOptions): Promise<{ response(): Response }>;
}

interface ObjectNamespace<Instance> {
  getByName(name: string): Omit<Instance, 'ctx' | 'env' | 'fetch'>;
}

interface MailSender {
  send(mail: {
    from: { email: string; name: string };
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<unknown>;
}

declare global {
  namespace Cloudflare {
    interface Env {
      EMAIL?: MailSender;
      FORWARD_KEY?: string;
      IMAGE_PROCESSOR: ObjectNamespace<ImageProcessor>;
      IMAGES: ImagesBinding;
      KOMODA: DurableObjectNamespace;
      PICTURES: R2Bucket;
      RESTORE_KEY?: string;
      VOICE?: DurableObjectNamespace;
    }
  }

  interface DurableObjectNamespace {
    getByName(name: string): { fetch: typeof fetch };
  }

  interface ImagesBinding {
    input(file: ReadableStream): Picture;
  }

  type Fetcher = Workers.Fetcher;
  type DurableObjectState = Workers.DurableObjectState;
  type DurableObjectStorage = Workers.DurableObjectStorage;
  type ImageOutputOptions = Workers.ImageOutputOptions;
  type ImageTransform = Workers.ImageTransform;
  type R2Bucket = Workers.R2Bucket;
  type R2Object = Workers.R2Object;
  type SqlStorage = Workers.SqlStorage;
  type SqlStorageCursor<T extends Record<string, Workers.SqlStorageValue>> =
    Workers.SqlStorageCursor<T>;
  type ScheduledController = Workers.ScheduledController;
  type SqlStorageValue = Workers.SqlStorageValue;
}
