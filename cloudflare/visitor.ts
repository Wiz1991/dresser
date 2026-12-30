interface Settings {
  FORWARD_KEY?: string;
}

const FORWARD_KEY = 'x-komoda-key';
const FORWARDED_VISITOR = 'x-komoda-visitor';
const FORWARDED_ADDRESS = 'x-komoda-address';

export function nameVisitor(request: Request, { FORWARD_KEY: key }: Settings) {
  const headers = new Headers(request.headers);
  const address = headers.get(FORWARDED_ADDRESS);
  const isForwarded = !!key && !!address && headers.get(FORWARD_KEY) === key;
  const visitor = headers.get(isForwarded ? FORWARDED_VISITOR : 'cf-connecting-ip');
  const url = isForwarded ? moveTo(request.url, address) : new URL(request.url);

  for (const name of [...headers.keys()]) {
    if (/^x-forwarded-|^x-komoda-|^forwarded$|^x-real-ip$/.test(name)) {
      headers.delete(name);
    }
  }

  headers.set('host', url.host);
  headers.set('x-forwarded-proto', url.protocol.slice(0, -1));

  if (visitor) {
    headers.set('x-forwarded-for', visitor);
  }

  return new Request(url, new Request(request, { headers }));
}

function moveTo(address: string, home: string) {
  const { pathname, search } = new URL(address);
  return new URL(pathname + search, home);
}
