const CACHE='pt-masil-morocco-v12-live-notice';
const FILES=['./','./index.html','./style.css','./app.js','./trip.json','./manifest.webmanifest','./icon-192.png','./icon-512.png','./cover.png'];
const scope=new URL(self.registration.scope);
const assetURLs=new Set(FILES.map(p=>new URL(p,scope).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(p=>new Request(new URL(p,scope).href,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('pt-masil-morocco-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const clean=new URL(u.href);clean.search='';clean.hash='';
 const key=e.request.mode==='navigate'?new URL('./index.html',scope).href:clean.href;
 if(e.request.mode!=='navigate'&&!assetURLs.has(key))return;
 const probe=u.searchParams.has('app-update');
 e.respondWith((async()=>{
  try{
   const r=await fetch(e.request,{cache:'no-store'});
   if(!r.ok){if(probe)return r;throw Error('network response error')}
   try{const c=await caches.open(CACHE);await c.put(key,r.clone())}catch{}
   return r;
  }catch{
   if(probe)return new Response('업데이트에 인터넷 연결이 필요합니다.',{status:503});
   const c=await caches.open(CACHE);const found=await c.match(key);
   return found||new Response('오프라인 파일이 없습니다.',{status:503});
  }
 })());
});

self.addEventListener('push',ev=>{let p={};try{p=ev.data.json()}catch{};ev.waitUntil(self.registration.showNotification(p.title||'모로코 여행 긴급 공지',{body:p.body||'여행수첩에서 최신 공지를 확인하세요.',icon:'./icon-192.png',badge:'./icon-192.png',tag:'morocco-notice-'+(p.id||'new'),renotify:true,vibrate:[300,160,300],requireInteraction:true,data:{id:p.id,url:new URL('./?notice='+encodeURIComponent(p.id||''),self.registration.scope).href}}))});
self.addEventListener('notificationclick',ev=>{ev.notification.close();ev.waitUntil((async()=>{const list=await self.clients.matchAll({type:'window',includeUncontrolled:true});const existing=list.find(c=>c.url.startsWith(self.registration.scope));if(existing){await existing.focus();existing.postMessage({type:'travel-notice'});return}await self.clients.openWindow(ev.notification.data?.url||self.registration.scope)})())});
