export const pack = (value: unknown): Buffer => Buffer.concat(packInParts(value));

export function packInParts(value: unknown): Buffer[] {
  const parts: Buffer[] = [];

  const text = JSON.stringify(value, function (this: any, key, plain) {
    const original = this[key];

    if (ArrayBuffer.isView(original)) {
      parts.push(Buffer.from(original.buffer, original.byteOffset, original.byteLength));
      return { $bytes: original.byteLength, buffer: Buffer.isBuffer(original) };
    }

    return plain;
  });

  const head = Buffer.from(text ?? 'null');
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  return [size, head, ...parts];
}

export function unpack(data: Buffer): any {
  const size = data.readUInt32LE(0);
  let at = 4 + size;

  const open = (value: any): any => {
    if (!value || typeof value !== 'object') {
      return value;
    }

    if ('$bytes' in value) {
      const part = data.subarray(at, at + value.$bytes);
      at += value.$bytes;
      return value.buffer ? part : new Uint8Array(part.buffer, part.byteOffset, part.length);
    }

    for (const key of Object.keys(value)) {
      value[key] = open(value[key]);
    }

    return value;
  };

  return open(JSON.parse(data.subarray(4, 4 + size).toString()));
}
