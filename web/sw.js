/* Scope is deliberately /ur/. No other application on this origin is touched. */
const VERSION='ur-shell-development',MEDIA='ur-media-v1';
const ROOT=new URL('./',self.location.href).pathname;
const SHELL=['','index.html','style.css','web-config.js','web-client.js','data.js','core.js','audio-loop.js','dictionary.js','desktop.js','android-audio.js','stories.js','shadowing.js','study-help.js','dictionary-ui.js','vocabulary.js','settings.js','listening.js','notes.js','families.js','folders.js','app.js','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png','apple-touch-icon.png'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(VERSION);
  for(const path of SHELL){const response=await fetch(ROOT+path,{cache:'reload'});if(!response.ok||response.redirected)throw new Error('Sign in first');await cache.put(ROOT+path,response);}
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('ur-shell-')&&key!==VERSION)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url),path=url.pathname.slice(ROOT.length);
  if(url.origin!==self.location.origin||!url.pathname.startsWith(ROOT)||event.request.method!=='GET'||path.startsWith('api/')||path==='login'||path.startsWith('resources/'))return;
  event.respondWith((async()=>{
    try{
      const response=await fetch(event.request);
      if(response.ok&&!response.redirected){
        // Range responses are partial, so only cache full audio objects.
        if(response.status===200){const cache=await caches.open(SHELL.includes(path)?VERSION:MEDIA);await cache.put(event.request,response.clone()).catch(()=>{});}
      }
      return response;
    }catch{
      let cached=await caches.match(event.request,{ignoreVary:true});
      if(!cached&&event.request.mode==='navigate')cached=await caches.match(ROOT);
      if(!cached)return new Response('Este contenido aún no está descargado.',{status:503});
      const range=event.request.headers.get('Range');
      if(range){const match=/^bytes=(\d+)-(\d*)$/.exec(range);if(match){const data=await cached.arrayBuffer(),start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),data.byteLength-1):data.byteLength-1;if(start> end)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${data.byteLength}`}});return new Response(data.slice(start,end+1),{status:206,headers:{'Content-Type':cached.headers.get('Content-Type'),'Content-Range':`bytes ${start}-${end}/${data.byteLength}`,'Accept-Ranges':'bytes','Content-Length':end-start+1}});}}
      return cached;
    }
  })());
});
