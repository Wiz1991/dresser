// A bucket that is as strict as a real one: it checks every signature from the published rules (AWS Signature Version 4), the checksums, the length and the address, and answers with the same XML and codes as Cloudflare R2.
// `s.mode` makes it misbehave: 'denied' (the key was taken away), 'error' (500), 'busy' (429 every other time), 'slow' (never answers), 'gone' (hangs up), 'rot' (keeps something else than was sent).
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
export type Mode = 'ok' | 'denied' | 'error' | 'busy' | 'slow' | 'gone' | 'rot';
export interface Kept {
  body: Buffer;
  type: string;
  md5: string;
  at: Date;
}
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const md5 = (b: Buffer) => createHash('md5').update(b).digest('hex');
const mac = (k: Buffer | string, text: string) =>
  createHmac('sha256', k).update(text, 'utf8').digest();
const quote = (text: string) =>
  [...Buffer.from(text)]
    .map(b =>
      /[A-Za-z0-9._~-]/.test(String.fromCharCode(b))
        ? String.fromCharCode(b)
        : '%' + b.toString(16).toUpperCase().padStart(2, '0'),
    )
    .join('');
const xml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
class No extends Error {
  status: number;
  code: string;
  more: string;
  constructor(status: number, code: string, message = code, more = '') {
    super(message);
    this.status = status;
    this.code = code;
    this.more = more;
  }
}

export async function startS3(
  o: {
    bucket?: string;
    keyId?: string;
    secret?: string /** most keys in one answer to a list */;
    page?: number;
    port?: number;
  } = {},
) {
  const bucket = o.bucket ?? 'wardrobe';
  const keyId = o.keyId ?? 'fa4e0000000000000000000000000001';
  const secret = o.secret ?? 'not-a-real-secret-0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJ';
  const objects = new Map<string, Kept>();
  const calls: { op: string; key: string; range?: string }[] = [];
  const s = {
    mode: 'ok' as Mode,
    objects,
    calls,
    page: o.page ?? 1000,
    /** requests that are being answered now, and the most there ever were */ now: 0,
    most: 0,
    url: '',
    env: {} as Record<string, string>,
    close: async () => {},
  };
  let turn = 0;
  /** The signature as the service works it out from the request it received, not from anything the client says about it. */
  function verify(q: http.IncomingMessage, url: URL, body: Buffer) {
    const match =
      /^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d{8})\/([^/]*)\/s3\/aws4_request, ?SignedHeaders=([a-z0-9;-]+), ?Signature=([0-9a-f]{64})$/.exec(
        q.headers.authorization ?? '',
      );
    if (!q.headers.authorization) {
      throw new No(403, 'AccessDenied', 'Anonymous access is not allowed');
    }
    if (!match) {
      throw new No(400, 'AuthorizationHeaderMalformed');
    }
    const [, who, day, region, names, sig] = match;
    const time = String(q.headers['x-amz-date'] ?? '');
    const said = String(q.headers['x-amz-content-sha256'] ?? '');
    const signed = names.split(';');
    if (!/^\d{8}T\d{6}Z$/.test(time) || !time.startsWith(day)) {
      throw new No(403, 'AccessDenied', 'Bad date');
    }
    if (
      Math.abs(
        Date.now() -
          Date.parse(time.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, '$1-$2-$3T$4:$5:$6Z')),
      ) >
      15 * 6e4
    ) {
      throw new No(403, 'RequestTimeTooSkewed');
    }
    if (who.length !== 32) {
      throw new No(
        400,
        'InvalidArgument',
        `Credential access key has length ${who.length}, should be 32`,
      );
    }
    if (who !== keyId) {
      throw new No(401, 'Unauthorized');
    }
    if (!['auto', 'us-east-1'].includes(region)) {
      throw new No(
        400,
        'InvalidRegionName',
        'The region name is not valid',
        '<Region>auto</Region>',
      );
    }
    if (!said) {
      throw new No(400, 'InvalidRequest', 'Missing x-amz-content-sha256');
    }
    if (signed.join() !== [...signed].sort().join() || !signed.includes('host')) {
      throw new No(403, 'SignatureDoesNotMatch');
    }
    for (const h of Object.keys(q.headers)) {
      if ((h.startsWith('x-amz-') || h === 'content-md5') && !signed.includes(h)) {
        throw new No(
          403,
          'AccessDenied',
          `There were headers present in the request which were not signed: ${h}`,
        );
      }
    }
    if (signed.includes('accept-encoding')) {
      throw new No(403, 'SignatureDoesNotMatch', 'accept-encoding is rewritten on the way');
    }
    const path = url.pathname
      .split('/')
      .map(x => quote(decodeURIComponent(x)))
      .join('/');
    const query = [...new URLSearchParams(url.search.slice(1).replaceAll('+', '%2B'))]
      .map(([k, value]) => [quote(k), quote(value)])
      .sort((a, b) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? -1 : 1))
      .map(p => p.join('='))
      .join('&');
    const canon = `${q.method}\n${path}\n${query}\n${signed
      .map(
        h =>
          `${h}:${String(q.headers[h] ?? '')
            .trim()
            .replace(/ +/g, ' ')}\n`,
      )
      .join('')}\n${names}\n${said}`;
    const to = `AWS4-HMAC-SHA256\n${time}\n${day}/${region}/s3/aws4_request\n${sha(canon)}`;
    const key = mac(mac(mac(mac(`AWS4${secret}`, day), region), 's3'), 'aws4_request');
    if (!timingSafeEqual(createHmac('sha256', key).update(to).digest(), Buffer.from(sig, 'hex'))) {
      throw new No(
        403,
        'SignatureDoesNotMatch',
        'The request signature we calculated does not match the signature you provided.',
      );
    }
    if (said !== 'UNSIGNED-PAYLOAD' && said !== sha(body)) {
      throw new No(400, 'XAmzContentSHA256Mismatch');
    }
  }
  const need = (key: string) => {
    const kept = objects.get(key);
    if (!kept) {
      throw new No(404, 'NoSuchKey', 'The specified key does not exist.');
    }
    return kept;
  };
  function answer(q: http.IncomingMessage, a: http.ServerResponse, body: Buffer) {
    const url = new URL(q.url!, 'http://x');
    const sent = q.headers['content-md5'];
    const send = (status: number, text = '', h: http.OutgoingHttpHeaders = {}) =>
      a
        .writeHead(status, {
          ...(text && { 'content-type': 'application/xml' }),
          'content-length': Buffer.byteLength(text),
          ...h,
        })
        .end(text);
    verify(q, url, body);
    if (s.mode === 'denied') {
      throw new No(403, 'AccessDenied', 'Access Denied');
    }
    const [, b, ...rest] = url.pathname.split('/').map(decodeURIComponent);
    const key = rest.join('/');
    if (b !== bucket) {
      throw new No(404, 'NoSuchBucket', 'The specified bucket does not exist.');
    }
    if (sent && Buffer.from(String(sent), 'base64').toString('hex') !== md5(body)) {
      throw new No(400, 'BadDigest');
    }
    const copySuffix = q.headers['x-amz-copy-source'] ? ' copy' : '';
    const op = `${q.method}${key ? copySuffix : ' bucket'}`;
    calls.push({ op, key, ...(q.headers.range && { range: q.headers.range }) });
    if (op === 'GET bucket') {
      if (url.searchParams.get('list-type') !== '2') {
        throw new No(501, 'NotImplemented');
      }
      const pre = url.searchParams.get('prefix') ?? '';
      const from = url.searchParams.get('continuation-token');
      const after = from ? Buffer.from(from, 'base64').toString() : '';
      const all = [...objects.keys()].filter(k => k.startsWith(pre) && k > after).sort();
      const some = all.slice(0, Math.min(s.page, +(url.searchParams.get('max-keys') ?? 1000)));
      const more = all.length > some.length;
      return send(
        200,
        `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>${bucket}</Name>${some
          .map(k => {
            const kept = objects.get(k)!;
            return `<Contents><Key>${xml(k)}</Key><Size>${kept.body.length}</Size><LastModified>${kept.at.toISOString()}</LastModified><ETag>&quot;${kept.md5}&quot;</ETag><StorageClass>STANDARD</StorageClass></Contents>`;
          })
          .join(
            '',
          )}<IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${Buffer.from(some.at(-1)!).toString('base64')}</NextContinuationToken>` : ''}<KeyCount>${some.length}</KeyCount><Prefix>${xml(pre)}</Prefix></ListBucketResult>`,
      );
    }
    if (op === 'POST bucket') {
      if (!url.searchParams.has('delete')) {
        throw new No(501, 'NotImplemented');
      }
      if (!sent) {
        throw new No(
          400,
          'InvalidRequest',
          'Missing required header for this request: Content-MD5',
        );
      }
      const keys = [...body.toString().matchAll(/<Object><Key>([^<]+)<\/Key><\/Object>/g)].map(
        match => match[1],
      );
      if (!keys.length || keys.length > 1000) {
        throw new No(400, 'MalformedXML');
      }
      keys.forEach(k => objects.delete(k));
      return send(
        200,
        '<?xml version="1.0" encoding="UTF-8"?><DeleteResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"></DeleteResult>',
      );
    }
    if (!key || Buffer.byteLength(key) > 1024) {
      throw new No(400, key ? 'KeyTooLongError' : 'MethodNotAllowed');
    }
    if (op === 'PUT copy') {
      const [, fb, ...fk] = decodeURIComponent(String(q.headers['x-amz-copy-source'])).split('/');
      if (fb !== bucket) {
        throw new No(404, 'NoSuchBucket');
      }
      const kept = need(fk.join('/'));
      objects.set(key, { ...kept, at: new Date() });
      return send(200, `<CopyObjectResult><ETag>&quot;${kept.md5}&quot;</ETag></CopyObjectResult>`);
    }
    if (op === 'PUT') {
      if (q.headers['content-length'] === undefined) {
        throw new No(411, 'MissingContentLength');
      }
      const stored =
        s.mode === 'rot' && body.length
          ? Buffer.concat([body.subarray(0, -1), Buffer.from([body.at(-1)! ^ 1])])
          : body;
      objects.set(key, {
        body: stored,
        type: q.headers['content-type'] ?? 'application/octet-stream',
        md5: md5(stored),
        at: new Date(),
      });
      return send(200, '', { etag: `"${md5(stored)}"` });
    }
    if (op === 'DELETE') {
      objects.delete(key);
      a.writeHead(204).end();
      return;
    }
    if (op === 'GET' || op === 'HEAD') {
      const kept = need(key);
      const n = kept.body.length;
      const h = {
        'content-type': kept.type,
        etag: `"${kept.md5}"`,
        'last-modified': kept.at.toUTCString(),
        'accept-ranges': 'bytes',
      };
      const match = op === 'GET' ? /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? '') : null;
      if (match) {
        const from = +match[1];
        const to = match[2] ? Math.min(+match[2], n - 1) : n - 1;
        if (from >= n) {
          throw new No(416, 'InvalidRange');
        }
        a.writeHead(206, {
          ...h,
          'content-length': to - from + 1,
          'content-range': `bytes ${from}-${to}/${n}`,
        }).end(kept.body.subarray(from, to + 1));
        return;
      }
      a.writeHead(200, { ...h, 'content-length': n }).end(op === 'HEAD' ? undefined : kept.body);
      return;
    }
    throw new No(405, 'MethodNotAllowed');
  }
  const server = http.createServer((q, a) => {
    s.now++;
    s.most = Math.max(s.most, s.now);
    a.on('close', () => s.now--);
    const parts: Buffer[] = [];
    if (s.mode === 'gone') {
      return void q.socket.destroy();
    }
    if (s.mode === 'slow') {
      return void q.resume();
    }
    q.on('data', d => parts.push(d)).on('end', () => {
      try {
        if (s.mode === 'error') {
          throw new No(500, 'InternalError', 'We encountered an internal error. Please try again.');
        }
        if (s.mode === 'busy' && turn++ % 2 === 0) {
          throw new No(
            429,
            'TooManyRequests',
            'Reduce your concurrent request rate for the same object.',
          );
        }
        answer(q, a, Buffer.concat(parts));
      } catch (error) {
        const no = error instanceof No ? error : new No(500, 'InternalError', String(error));
        const text =
          q.method === 'HEAD'
            ? ''
            : `<?xml version="1.0" encoding="UTF-8"?><Error><Code>${no.code}</Code><Message>${xml(no.message)}</Message>${no.more}</Error>`;
        a.writeHead(no.status, {
          'content-type': 'application/xml',
          'content-length': Buffer.byteLength(text),
        }).end(text);
      }
    });
  });
  await new Promise<void>(ok => server.listen(o.port ?? 0, '127.0.0.1', ok));
  s.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  s.env = {
    S3_ENDPOINT: s.url,
    S3_BUCKET: bucket,
    S3_ACCESS_KEY_ID: keyId,
    S3_SECRET_ACCESS_KEY: secret,
  };
  s.close = async () => {
    server.closeAllConnections();
    await new Promise(ok => server.close(ok));
  };
  return s;
}
export type FakeS3 = Awaited<ReturnType<typeof startS3>>;
