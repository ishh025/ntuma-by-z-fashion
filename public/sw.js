const cacheName='ntuma-store-3',assets=['/','/app.webmanifest','/192.png','/512.png']
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(assets)).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith('ntuma-store-')&&name!==cacheName)await caches.delete(name)
 await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url)
 if(e.request.method!=='GET'||url.origin!==location.origin||(!assets.includes(url.pathname)&&!url.pathname.startsWith('/api/photo/')))return
 e.respondWith((async()=>{
 const cache=await caches.open(cacheName)
 try{
 const result=await fetch(e.request)
 if(result.ok&&!result.redirected&&(!url.pathname.startsWith('/api/photo/')||result.headers.get('Cache-Control')?.includes('public')))await cache.put(url.pathname,result.clone())
 return result
 }catch{return await cache.match(url.pathname)||Response.error()}
 })())
})
