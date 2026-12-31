const CACHE='pt-masil-morocco-v7-map-cover';
const FILES=['./','./index.html','./style.css','./app.js','./trip.json','./manifest.webmanifest','./icon-192.png','./icon-512.png','./cover.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('pt-masil-morocco-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin)return;const scope=new URL(self.registration.scope);if(!u.pathname.startsWith(scope.pathname))return;
 const key=u.pathname.endsWith('/trip.json')?new URL('./trip.json',scope).href:e.request.mode==='navigate'?new URL('./index.html',scope).href:e.request;
 e.respondWith(fetch(e.request).then(async r=>{if(r.ok){const c=await caches.open(CACHE);await c.put(key,r.clone())}return r}).catch(async()=>{const found=await caches.match(key);return found||new Response('오프라인 파일이 없습니다.',{status:503})}))});
