const VERSION = 'dev', FILES = [];
FILES.push('/theme.js');
const SHELL = 'dresser-shell-' + VERSION, DATA = 'dresser-data', MEDIA = 'dresser-media', SHARED = 'dresser-shared', EXTRA = 'dresser-assets';
const MAX = { [MEDIA]: 180e6, [EXTRA]: 60e6 }, WAIT = 5000, GIVE_UP = 25000;

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(SHELL);
  await Promise.all(FILES.map(async f => { const had = f.startsWith('/assets/') && await caches.match(f); if (had) return c.put(f, had); await store(c, f); }));
})()));

async function store(c, f, tries = 4) {
  try { const r = await fetch(new Request(f, { cache: 'reload' })); if (!r.ok) throw new Error(f); await c.put(f, r); }
  catch (x) { if (tries === 1) throw x; await new Promise(done => setTimeout(done, 1500 / tries)); await store(c, f, tries - 1); }
}

async function fill() {
  const c = await caches.open(SHELL), had = (await c.keys()).map(k => new URL(k.url).pathname), missing = FILES.filter(f => !had.includes(f)), isHashed = f => f.startsWith('/assets/');
  await Promise.all(missing.filter(isHashed).map(f => store(c, f, 1)));
  await Promise.all(missing.filter(f => !isHashed(f)).map(f => store(c, f, 1)));
}

self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('dresser-shell-') && k !== SHELL) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', e => { if (e.data === 'apply') self.skipWaiting(); if (e.data === 'fill') e.waitUntil(fill().catch(() => {})); if (e.data === 'forget') e.waitUntil(forget().then(() => e.ports[0]?.postMessage('done'))); });

const TURNS = ['/api/logout', '/api/tablets/pair', '/api/wall'];

self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (u.origin !== location.origin) return;
  if (q.method === 'POST' && TURNS.includes(u.pathname)) return e.respondWith(fetch(q).then(async r => { if (r.ok) await forget(); return r; }));
  if (q.method === 'POST' && u.pathname === '/share') return e.respondWith(takeShared(q));
  if (q.method !== 'GET') return;
  if (u.pathname === '/api/state' || u.pathname === '/api/session') return e.respondWith(latest(e, u.pathname));
  if (/^\/(api\/|healthz)/.test(u.pathname)) return;
  if (u.pathname.startsWith('/media/')) return e.respondWith(keep(e, MEDIA));
  if (u.pathname.startsWith('/assets/')) return e.respondWith(shell(q).then(r => r || keep(e, EXTRA)));
  if (q.mode === 'navigate') return e.respondWith(shell('/index.html').then(r => r || fetch(q)));
  if (FILES.includes(u.pathname)) e.respondWith(shell(q).then(r => r || fetch(q)));
});

const shell = async q => (await caches.open(SHELL)).match(q, { ignoreVary: true, ignoreSearch: true });

async function takeShared(q) {
  const form = await q.formData(), text = ['title', 'text', 'url'].map(n => form.get(n)).filter(Boolean).join('\n'), files = form.getAll('files').filter(f => f.size);
  await caches.delete(SHARED); const c = await caches.open(SHARED);
  await Promise.all([c.put('/share/text', new Response(text)), ...files.map((f, i) => c.put('/share/' + i, new Response(f, { headers: { 'content-type': f.type || 'image/jpeg' } })))]);
  return Response.redirect('/#add-shared', 303);
}

let isAway = false;
let epoch = 0;
async function forget() { epoch++; await Promise.all([DATA, MEDIA, SHARED].map(n => caches.delete(n))); }

async function latest(e, path) {
  const c = await caches.open(DATA), had = await c.match(path), at = epoch; let late = false;

  const net = (async () => {
    const r = await fetch(e.request, { cache: 'no-store', signal: AbortSignal.timeout(GIVE_UP) }), json = r.headers.get('content-type')?.includes('json');
    if (r.status === 401 && json) { await forget(); return r; }
    if (had && !json) throw new Error('not the app');
    isAway = false;
    if (r.ok && json) { const copy = r.clone(); if (path === '/api/session' && !(await r.clone().json()).role) await forget(); else if (at === epoch) await (await caches.open(DATA)).put(path, copy); }
    if (late) (await self.clients.get(e.clientId))?.postMessage({ type: 'fresh' });
    return r;
  })();

  if (!had) return net;
  e.waitUntil(net.catch(() => {}));

  return Promise.race([net.catch(() => null), new Promise(f => setTimeout(f, WAIT, null))]).then(async r => {
    if (r) return r; late = isAway = true; if (at !== epoch) return new Response('{"error":"Please sign in.","code":"signed_out"}', { status: 401, headers: { 'content-type': 'application/json' } });
    const j = await had.json(); return new Response(JSON.stringify(path === '/api/state' ? { ...j, stale: true, now: Date.now() } : j), { headers: { 'content-type': 'application/json' } });
  });
}

let puts = 0;

async function keep(e, name) {
  const c = await caches.open(name), hit = await c.match(e.request, { ignoreVary: true }); if (hit) return hit;
  const other = name === MEDIA && await otherSize(c, e.request); if (other && (other.isEnough || isAway)) return other.answer();
  let r; const at = epoch;
  try { r = await Promise.race([fetch(e.request), ...(other ? [new Promise((_, no) => setTimeout(no, WAIT / 2, new Error('too slow')))] : [])]); } catch (x) { if (other) return other.answer(); throw x; }
  const type = r.headers.get('content-type') || '';

  if (r.status === 200 && !type.includes('html') && !type.includes('json')) { const copy = r.clone(); e.waitUntil((async () => {
    const b = await copy.blob(); if (b.size > MAX[name] / 4 || at !== epoch) return;
    try { await (await caches.open(name)).put(e.request, new Response(b, { headers: { 'content-type': type, 'x-size': String(b.size), 'x-content-type-options': 'nosniff' } })); } catch { return trim(name, MAX[name] / 2); }
    if (++puts % 20 === 0) await trim(name, MAX[name]);
  })().catch(() => {})); }

  return r;
}

const widthOf = url => +(new URL(url).searchParams.get('w') || Infinity);

async function otherSize(c, q) {
  const all = (await c.keys(q, { ignoreVary: true, ignoreSearch: true })).sort((a, b) => widthOf(a.url) - widthOf(b.url)), best = all.find(k => widthOf(k.url) >= widthOf(q.url)) ?? all.at(-1);
  return best && { isEnough: widthOf(best.url) >= widthOf(q.url), answer: () => c.match(best, { ignoreVary: true }) };
}

async function trim(name, max) {
  const c = await caches.open(name), all = await Promise.all((await c.keys()).map(async k => [k, +((await c.match(k, { ignoreVary: true }))?.headers.get('x-size') ?? 1e5)])); let sum = all.reduce((a, b) => a + b[1], 0);
  for (const [k, n] of all) { if (sum <= max) break; await c.delete(k, { ignoreVary: true }); sum -= n; }
}

const inside = link => { try { const u = new URL(link || '/', location.origin + '/'); return u.origin === location.origin ? u : new URL('/', location.origin); } catch { return new URL('/', location.origin); } };

self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { d = { body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(String(d.title || 'Komoda'), { body: d.body ? String(d.body) : undefined, tag: d.key || d.tag || undefined, icon: '/icon-192.png', badge: '/badge-96.png', data: { link: inside(d.link || d.url).href, kind: d.kind } }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close(); const { link, kind = 'other' } = e.notification.data ?? {}, u = inside(link), counted = new URL(u); counted.searchParams.set('alert', kind);

  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }), c = all.find(x => x.focused) ?? all.find(x => x.visibilityState === 'visible') ?? all[0];
    if (!c) return self.clients.openWindow(counted.href); c.postMessage({ type: 'go', hash: u.hash, alert: kind }); try { await c.focus(); } catch { await self.clients.openWindow(u.href); }
  })());
});

self.addEventListener('pushsubscriptionchange', e => e.waitUntil((async () => {
  const o = e.oldSubscription?.options, s = e.newSubscription ?? (o && await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: o.applicationServerKey })); if (s) await fetch('/api/push/subscribe', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-dresser': '1' }, body: JSON.stringify(s) });
})()));
