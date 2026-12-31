import { createHash } from 'node:crypto';

interface Kept {
  bytes: Uint8Array<ArrayBuffer>;
  uploaded: Date;
  type?: string;
}

interface Range {
  offset: number;
  length: number;
}

export type FakeBucket = R2Bucket & {
  files: Map<string, Kept>;
  failWith(error?: Error): void;
};

export function makeBucket({ page = 1000 } = {}): FakeBucket {
  const files = new Map<string, Kept>();
  let failure: Error | undefined;

  const ask = async <T>(work: () => T): Promise<T> => {
    if (failure) {
      throw failure;
    }

    return work();
  };

  const describe = (key: string, { bytes, uploaded, type }: Kept) => ({
    key,
    size: bytes.length,
    uploaded,
    httpMetadata: { contentType: type },
    checksums: { md5: createHash('md5').update(bytes).digest() },
  });

  const bucket = {
    files,

    failWith(error?: Error) {
      failure = error;
    },

    put: (key: string, content: Uint8Array, options?: { httpMetadata?: { contentType: string } }) =>
      ask(() => {
        const type = options?.httpMetadata?.contentType;
        files.set(key, { bytes: Uint8Array.from(content), uploaded: new Date(), type });
      }),

    get: (key: string, { range }: { range?: Range } = {}) =>
      ask(() => {
        const kept = files.get(key);
        if (!kept) {
          return null;
        }

        const { offset, length } = range ?? { offset: 0, length: kept.bytes.length };
        const part = kept.bytes.slice(offset, offset + length);
        const { body } = new Response(part);
        return { ...describe(key, kept), body, arrayBuffer: async () => part.buffer };
      }),

    head: (key: string) =>
      ask(() => {
        const kept = files.get(key);
        return kept ? describe(key, kept) : null;
      }),

    delete: (keys: string | string[]) =>
      ask(() => {
        for (const key of [keys].flat()) {
          files.delete(key);
        }
      }),

    list: ({ prefix = '', cursor = '' }: { prefix?: string; cursor?: string } = {}) =>
      ask(() => {
        const keys = [...files.keys()].filter(key => key.startsWith(prefix) && key > cursor).sort();
        const some = keys.slice(0, page);
        const objects = some.map(key => describe(key, files.get(key)!));
        const truncated = keys.length > page;
        return { objects, truncated, ...(truncated && { cursor: some.at(-1) }) };
      }),
  };

  return bucket as unknown as FakeBucket;
}
