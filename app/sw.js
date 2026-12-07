// Hora Perfeita: abre rápido e funciona sem internet (os dados sincronizam quando a conexão volta)
const V='bj-app-v3';
const CORE=['./','index.html','manifest.webmanifest','../config.js','../icons/bj-192.png','../icons/bj-32.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('bj-app-')&&k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
 if(u.origin!==location.origin&&!/(fonts\.(googleapis|gstatic)\.com|www\.gstatic\.com|cdnjs\.cloudflare\.com)$/.test(u.hostname))return;
 // páginas e configurações: sempre tenta a versão nova primeiro
 e.respondWith(fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match(r).then(m=>m||caches.match('index.html'))))});

// avisos no celular (enviados pelo GitHub Actions)
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(_){d={title:'Hora Perfeita',body:e.data?e.data.text():''}}
 e.waitUntil(self.registration.showNotification(d.title||'Hora Perfeita',{body:d.body||'',tag:d.tag||'bj',icon:'../icons/bj-192.png',badge:'../icons/bj-192.png',data:{url:d.url||'./#agenda'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const url=(e.notification.data&&e.notification.data.url)||'./#agenda';
 e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{for(const c of l){if('focus' in c)return c.focus()}return clients.openWindow(url)}))});
