export default {
  fetch(request, { TO, KEY }) {
    const { pathname, search } = new URL(request.url);
    const headers = new Headers(request.headers);
    headers.set('x-komoda-key', KEY);
    headers.set('x-komoda-visitor', request.headers.get('cf-connecting-ip') ?? '');

    return fetch(
      new Request(
        new URL(pathname + search, TO),
        new Request(request, { headers, redirect: 'manual' }),
      ),
    );
  },
};
