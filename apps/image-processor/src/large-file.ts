const LARGE = 16 * 2 ** 20;
const PART = 2 ** 20;

export type SentFile = Uint8Array | ReadableStream<Uint8Array>;

export function sendFile(file: Uint8Array): SentFile {
  if (file.length < LARGE) {
    return file.length === file.buffer.byteLength ? file : new Uint8Array(file);
  }

  let at = 0;

  return new ReadableStream({
    type: 'bytes',
    pull(controller) {
      controller.enqueue(new Uint8Array(file.subarray(at, at + PART)));
      at += PART;

      if (at >= file.length) {
        controller.close();
      }
    },
  });
}

export const receiveFile = async (file: SentFile): Promise<Buffer> =>
  file instanceof ReadableStream
    ? Buffer.from(await new Response(file as BodyInit).arrayBuffer())
    : Buffer.from(file.buffer, file.byteOffset, file.length);
