// @ts-nocheck
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const version = JSON.parse(readFileSync('package.json', 'utf8')).version, buildId = String(Date.now());
const SW = `
const C = CACHE_NAME;
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(async c => {
  const add = u => c.add(new Request(u, { cache: 'reload' }));
  // 실행에 꼭 필요한 파일을 못 받으면 설치를 실패시켜 이전 버전을 유지
  const core = PRECACHE_URLS.filter(u => u === './index.html' || u.endsWith('.js'));
  await Promise.all(core.map(add));
  const rest = PRECACHE_URLS.filter(u => !core.includes(u));
  for (let i = 0; i < rest.length; i += 12) await Promise.allSettled(rest.slice(i, i + 12).map(add));
})); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('murim-cache-') && n !== C).map(n => caches.delete(n)))).then(() => clients.claim())));
self.addEventListener('message', e => { if (e.data?.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(registration.scope) || u.pathname.endsWith('/version.json')) return;
  const nav = r.mode === 'navigate', key = nav ? './index.html' : r;
  const net = opt => fetch(r, opt).then(async res => { if (res.ok) await (await caches.open(C)).put(key, res.clone()); return res; });
  const hit = () => caches.open(C).then(c => c.match(key, { ignoreSearch: true, ignoreVary: true }));
  e.respondWith(nav ? net({ cache: 'no-store' }).catch(hit) : hit().then(x => x || net({ cache: 'no-cache' })));
});`;
function murimPwaPlugin() {
  return { name: 'murim-pwa', apply: 'build', closeBundle() {
    writeFileSync('dist/version.json', JSON.stringify({ version, buildId }));
    const urls = readdirSync('dist', { recursive: true, withFileTypes: true }).filter(f => f.isFile() && f.name !== 'sw.js')
      .map(f => './' + (f.parentPath + '/' + f.name).replace(/\\/g, '/').replace(/^.*?dist\//, ''));
    writeFileSync('dist/sw.js', `const CACHE_NAME = "murim-cache-${buildId}";\nconst PRECACHE_URLS = ${JSON.stringify(urls)};${SW}`);
  } };
}
export default { base: './', plugins: [murimPwaPlugin()], define: { __VERSION__: JSON.stringify(version), __APP_BUILD_ID__: JSON.stringify(buildId) } };
