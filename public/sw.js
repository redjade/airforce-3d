// Only handle navigations within this app. Never cache room traffic, links or game bundles.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.mode !== 'navigate' || request.method !== 'GET') return;
  const url = new URL(request.url);
  const base = new URL(self.registration.scope);
  if (url.origin !== base.origin || ![base.pathname, base.pathname+'index.html'].includes(url.pathname)) return;
  event.respondWith(fetch(request, {cache:'no-cache'}).catch(() => new Response(
    '<html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Airforce 3D</title>' +
    '<body style="background:#0b203a;color:white;padding:8%;font:18px system-ui"><h1>Airforce 3D</h1>' +
    '<p>인터넷 연결을 확인한 뒤 다시 열어 주세요.</p><a style="color:#a1deff" href="">다시 시도</a></body></html>',
    {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});
