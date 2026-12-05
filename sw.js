import {refreshAppShell} from './offline-core.mjs';

const root = new URL('./',self.location.href);
const meta = 'ascolta-v2-app-meta';
const prefix = 'ascolta-v2-app-';
const fixed = ['manifest.webmanifest','icon.svg','icon-192.png','icon-512.png',
  'fonts/dm-sans-variable.woff2','fonts/newsreader-variable.woff2'];
let running;
function update() {
  if(!running)running=refreshAppShell({
    root:root.href,assets:fixed.map(path=>new URL(path,root).href),caches,
    metaName:meta,cachePrefix:prefix+'shell-',fetcher:url=>fetch(url,{cache:'no-store',credentials:'omit'})
  }).catch(()=>null).finally(()=>{running=null;});
  return running;
}
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith('ak-pages-ascolta-'))await caches.delete(name);
  await self.clients.claim();
  await update();
})()));
self.addEventListener('message',event=>{if(event.source?.url?.startsWith(root.href)&&event.data?.type==='SHELL_UPDATE')event.waitUntil(update());});
self.addEventListener('fetch',event=>{
  const {request}=event;
  const url=new URL(request.url);
  if(request.method!=='GET'||!url.href.startsWith(root.href)||url.pathname.startsWith(root.pathname+'edition/'))return;
  const shell=request.mode==='navigate'&&url.pathname===root.pathname;
  const resource=url.pathname.startsWith(root.pathname+'assets/')||fixed.some(path=>url.pathname===root.pathname+path);
  if(!shell&&!resource)return;
  event.respondWith((async()=>{
    try{return await fetch(request);}
    catch{
      const changed=await caches.match('/_offline/shell',{cacheName:meta});
      const state=changed&&await changed.json();
      const saved=state&&await caches.match(shell?root.href:request,{cacheName:state.cacheName});
      return saved||new Response('Open Ascolta online before reading offline.',{status:503});
    }
  })());
});
