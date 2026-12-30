import { prepareZXingModule } from 'zxing-wasm/reader';
import reader from 'zxing-wasm/reader/zxing_reader.wasm';

let ready: Promise<unknown> | undefined;

export const loadEngine = () =>
  (ready ??= prepareZXingModule({
    overrides: {
      instantiateWasm(imports, take) {
        const instance = new WebAssembly.Instance(reader, imports);
        (take as (made: WebAssembly.Instance, from: WebAssembly.Module) => void)(instance, reader);
        return instance.exports;
      },
    },
    fireImmediately: true,
  }));
