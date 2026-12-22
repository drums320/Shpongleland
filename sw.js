const C="daily5-v21";
const ASSETS=["./","./index.html","./manifest.json","./mute.js","./drive.js","./icon-192.png","./icon-512.png","./apple-touch-icon.png"];
const clean=async r=>{
  if(!r||!r.redirected)return r;
  const b=await r.clone().blob();
  const h=new Headers();["content-type","cache-control"].forEach(k=>{const v=r.headers.get(k);if(v)h.set(k,v)});
  return new Response(b,{status:200,statusText:"OK",headers:h});
};
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>Promise.all(ASSETS.map(a=>fetch(a,{cache:"reload"}).then(clean).then(r=>{if(r&&r.ok)return c.put(a,r)}).catch(()=>{})))))});
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{
  const q=e.request;
  if(q.method!=="GET")return;
  const u=new URL(q.url);
  if(u.origin!==location.origin)return;
  e.respondWith((async()=>{
    const c=await caches.open(C);
    let hit=await c.match(q,{ignoreSearch:true});
    if(!hit&&q.mode==="navigate")hit=await c.match("./index.html")||await c.match("./");
    const net=fetch(q,{cache:"no-store"}).then(async r=>{const k=await clean(r);if(k&&k.ok)await c.put(q.mode==="navigate"?"./index.html":q,k.clone());return k}).catch(()=>null);
    if(hit){e.waitUntil(net);return hit}
    const r=await net;
    return r||new Response("Offline",{status:503});
  })());
});
