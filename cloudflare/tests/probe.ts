const [base, key] = process.argv.slice(2);
const password = 'a long made-up password';
let cookie = '';

const call = (method: string, path: string, body?: object) =>
  fetch(base + path, {
    method,
    redirect: 'manual',
    headers: {
      cookie,
      'x-try-key': key,
      'x-dresser': '1',
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });

async function show(name: string, method: string, path: string, body?: object) {
  const start = Date.now();
  const answer = await call(method, path, body);
  const text = await answer.text();

  console.log(name.padEnd(34), answer.status, `${Date.now() - start} ms`, `${text.length} letters`);

  if (answer.status >= 400) {
    console.log(text.slice(0, 300));
  }

  cookie =
    answer.headers
      .getSetCookie()
      .map(line => line.split(';')[0])
      .join('; ') || cookie;

  return text;
}

await show('the app starts', 'GET', '/healthz');
await show('health', 'GET', '/healthz');
await show('first account', 'POST', '/api/setup', { name: 'Ann', password });
await show('sign in with a password', 'POST', '/api/sign-in', { name: 'Ann', password });
await show('sample wardrobe', 'POST', '/api/sample', {});

for (let round = 1; round <= 5; round++) {
  await show(`everything the app shows, ${round}`, 'GET', '/api/state');
}

const { items } = JSON.parse(await show('state', 'GET', '/api/state'));
const [first] = items;

for (let round = 1; round <= 5; round++) {
  await show(`change one piece, ${round}`, 'PATCH', `/api/items/${first.id}`, {
    notes: `n${round}`,
  });
}

for (const rounds of [1e6, 1e7, 1e8, 1e9]) {
  await show(`busy, ${rounds} rounds`, 'GET', `/_busy?rounds=${rounds}`);
}

console.log(await show('used', 'GET', '/_used'));
