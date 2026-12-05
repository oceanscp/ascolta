export function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!match || !size || (!match[1] && !match[2])) return null;
  let start, end;
  if (!match[1]) { const suffix = Number(match[2]); if (!suffix) return null; start = Math.max(0, size - suffix); end = size - 1; }
  else { start = Number(match[1]); end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1; }
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start <= end && start < size ? {start,end} : null;
}

export async function downloadRevision(urls, {cache, fetcher, commit, progress = () => {}}) {
  const unique = [...new Set(urls)];
  for (let i = 0; i < unique.length; i++) {
    const url = unique[i];
    const response = await fetcher(url);
    if (response.status !== 200 || response.redirected) throw new Error('Download interrupted. Try again with a stable connection.');
    const type = response.headers.get('content-type') || '';
    if ((url.includes('.mp3') && !type.startsWith('audio/')) || (url.includes('/api/catalog') && !type.includes('application/json')))
      throw new Error('The server did not return the requested file.');
    await cache.put(url, response);
    progress(i + 1, unique.length);
  }
  await commit();
}

export async function stageRevision(catalog,urls,{caches,fetcher,progress,stillValid=()=>true,catalogKey='/api/catalog',metaName='ak-meta-1',cachePrefix='ak-book-'}) {
  const cacheName=`${cachePrefix}${catalog.revision}-${crypto.randomUUID()}`;
  const cache=await caches.open(cacheName);
  const state={revision:catalog.revision,cacheName,chapters:catalog.chapters.length,at:Date.now()};
  try{
    await downloadRevision(urls,{cache,fetcher,progress,commit:async()=>{
      const downloaded=await(await cache.match(catalogKey)).json();
      if(downloaded.revision!==catalog.revision)throw new Error('The book changed during the download. Please try again.');
      if(!stillValid())throw new Error('Download cancelled.');
      await(await caches.open(metaName)).put('/_offline/active',Response.json(state));
    }});
  }catch(error){await caches.delete(cacheName);throw error;}
  // Cleanup is after commit and cannot invalidate a successfully saved copy.
  await Promise.all((await caches.keys()).filter(k=>k.startsWith(cachePrefix)&&k!==cacheName).map(k=>caches.delete(k))).catch(()=>{});
  return state;
}

export async function removeBookRevision({caches, metaName, cachePrefix}) {
  const meta = await caches.open(metaName);
  await meta.delete('/_offline/active');
  const revisions = (await caches.keys()).filter(name => name.startsWith(cachePrefix));
  await Promise.all(revisions.map(name => caches.delete(name)));
}

export function createPinQueue(run, keyOf = () => 'default') {
  const pending = new Map();
  let running = null;
  async function drain() {
    try {
      while (pending.size) {
        const [key, job] = pending.entries().next().value;
        pending.delete(key);
        await run(job);
      }
    } finally {
      running = null;
    }
  }
  return {
    enqueue(job) {
      pending.set(keyOf(job), job);
      if (!running) running = drain();
      return running;
    },
    clear(key) {
      if (key === undefined) pending.clear();
      else pending.delete(key);
    }
  };
}

export async function refreshAppShell({root,assets=[],caches,metaName,cachePrefix,fetcher}){
 const response=await fetcher(root);
 if(response.status!==200||response.redirected)throw new Error('The reader could not be updated.');
 const html=await response.clone().text();
 const origin=new URL(root);
 const resources=[...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["']([^"']+)["'][^>]*>/gi)].map(match=>new URL(match[1],root)).filter(url=>url.origin===origin.origin&&url.pathname.startsWith(origin.pathname)).map(url=>url.href);
 const urls=[...new Set([root,...resources,...assets])];
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(html));
 const signature=Array.from(new Uint8Array(hash)).map(n=>n.toString(16).padStart(2,'0')).join('');
 const meta=await caches.open(metaName),previous=await meta.match('/_offline/shell');
 if(previous){
  const saved=await previous.json();
  if(saved.signature===signature){const cache=await caches.open(saved.cacheName);if((await Promise.all(urls.map(url=>cache.match(url)))).every(Boolean))return saved;}
 }
 const cacheName=cachePrefix+crypto.randomUUID(),cache=await caches.open(cacheName);
 const state={cacheName,signature,at:Date.now()};
 try{
  await downloadRevision(urls,{cache,fetcher:url=>url===root?Promise.resolve(response.clone()):fetcher(url),commit:()=>meta.put('/_offline/shell',Response.json(state))});
 }catch(error){await caches.delete(cacheName);throw error;}
 await Promise.all((await caches.keys()).filter(key=>key.startsWith(cachePrefix)&&key!==cacheName).map(key=>caches.delete(key))).catch(()=>{});
 return state;
}
