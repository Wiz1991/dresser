import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';

const engine = createRequire(import.meta.url).resolve('zxing-wasm/writer/zxing_writer.wasm');

export async function qrCode(text: string): Promise<Buffer> {
  const wasm = readFileSync(engine);

  prepareZXingModule({
    overrides: { wasmBinary: new Uint8Array(wasm).buffer as ArrayBuffer },
  });

  const { image, error } = await writeBarcode(text, { format: 'QRCode', scale: 8 });
  if (!image) {
    throw new Error(error);
  }

  return Buffer.from(await image.arrayBuffer());
}
