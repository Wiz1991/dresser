import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { prepareZXingModule } from 'zxing-wasm/reader';

let ready: Promise<unknown> | undefined;

export const loadEngine = () =>
  (ready ??= readFile(createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm'))
    .then(b =>
      prepareZXingModule({
        overrides: {
          wasmBinary: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer,
        },
        fireImmediately: true,
      }),
    )
    .catch(error => {
      ready = undefined;
      throw error;
    }));
