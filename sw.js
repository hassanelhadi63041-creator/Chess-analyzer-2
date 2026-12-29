const P='ca2-',C=P+'1';
const FILES=['./','index.html','app.js','manifest.json','icon-192.png','icon-512.png',
'https://cdnjs.cloudflare.com/ajax/libs/chess.js/0.10.3/chess.min.js',
'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js'];
const OPT=['stockfish-18-lite-single.js','stockfish-18-lite-single.wasm'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FILES).then(()=>Promise.allSettled(OPT.map(f=>c.add(f))))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith(P)&&n!==C).map(n=>caches.delete(n)))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.hostname==='lichess.org')return;
  const cached=()=>caches.open(C).then(c=>c.match(e.request));
  const net=()=>fetch(e.request).then(r=>{if(r.ok){const x=r.clone();caches.open(C).then(c=>c.put(e.request,x))}return r});
  const big=u.pathname.includes('stockfish')||u.origin!==location.origin;
  e.respondWith(big?cached().then(r=>r||net()):net().catch(cached));
});
