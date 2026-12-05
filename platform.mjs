export const PAGE_BASE='/ascolta/';
export const PUBLISH_URL='https://github.com/oceanscp/ascolta-reader/upload/main/incoming';
export const CACHE_PREFIX='ak-pages-ascolta-';
export const META_NAME=CACHE_PREFIX+'meta-1';
export const BOOK_PREFIX=CACHE_PREFIX+'book-';
export const DEFAULT_BOOK_ID='rules-of-engagement';
export function publicCatalogLocation(value,origin=globalThis.location?.origin||'https://oceanscp.github.io'){
 try{const url=new URL(value,pageURL('',origin));return !url.username&&!url.password&&!url.hash&&url.origin===origin&&url.pathname.startsWith(PAGE_BASE)&&url.pathname.endsWith('.json');}catch{return false;}
}
export function bookCacheNames(bookId=DEFAULT_BOOK_ID){
 if(!/^[a-z][a-z0-9-]{0,63}$/.test(bookId))throw new Error('Invalid book identifier.');
 return bookId===DEFAULT_BOOK_ID?{metaName:META_NAME,cachePrefix:BOOK_PREFIX}:{metaName:CACHE_PREFIX+'meta-book/'+bookId,cachePrefix:CACHE_PREFIX+'saved-book/'+bookId+'/'};
}
export const pageURL=(path='',origin=globalThis.location?.origin||'https://oceanscp.github.io')=>new URL(PAGE_BASE+path.replace(/^\//,''),origin).href;
export const audioURL=(path,origin=globalThis.location?.origin||'https://oceanscp.github.io',source=pageURL('edition/manifest.json',origin))=>new URL(path,source).href;
const hasAudio = track => typeof track?.audio === 'string' && !!track.audio.trim() &&
 Number.isFinite(track.audioStart) && track.audioStart >= 0 && Number.isFinite(track.audioEnd) &&
 track.audioEnd > track.audioStart && Array.isArray(track.records);
export const PRIMARY_NARRATION = 'primary';

function validNarrations(chapter) {
 if (chapter.narrations === undefined) return true;
 if (!Array.isArray(chapter.narrations)) return false;
 const voices = new Set([PRIMARY_NARRATION]), paragraphs = new Set(chapter.records.map(row => row?.id));
 return chapter.narrations.every(track => {
  if (!hasAudio(track) || typeof track.id !== 'string' || !track.id.trim() || voices.has(track.id) ||
      typeof track.voice !== 'string' || !track.voice.trim() || !Number.isSafeInteger(track.bytes) || track.bytes <= 0) return false;
  voices.add(track.id);
  const seen = new Set();
  return track.records.every(row => {
   if (!row || !paragraphs.has(row.id) || seen.has(row.id)) return false;
   seen.add(row.id);
   return row.start === undefined && row.end === undefined ||
    Number.isFinite(row.start) && Number.isFinite(row.end) && row.start >= track.audioStart &&
    row.end >= row.start && row.end <= track.audioEnd + .1;
  });
 });
}

export const validCatalog = data => typeof data?.revision === 'string' && Array.isArray(data.chapters) &&
 data.chapters.length > 0 && data.chapters.every(c => hasAudio(c) && typeof c.id === 'string' &&
  typeof c.title === 'string' && validNarrations(c));

export function normalizeCatalog(data, source, origin = globalThis.location?.origin) {
 const resolve = path => audioURL(path, origin, source);
 const chapters = data.chapters.map(chapter => {
  const normalized = {...chapter, audio:resolve(chapter.audio)};
  if (chapter.narrations) normalized.narrations = chapter.narrations.map(track => {
   const timing = new Map(track.records.map(row => [row.id, row]));
   const records = chapter.records.map(({start, end, ...text}) => {
    const row = timing.get(text.id);
    return row?.start === undefined ? text : {...text,start:row.start,end:row.end};
   });
   return {...track,audio:resolve(track.audio),records};
  });
  return normalized;
 });
 return {...data,chapters};
}

export function catalogAudioURLs(catalog) {
 return [...new Set(catalog.chapters.flatMap(ch => [ch.audio,...(ch.narrations || []).map(track => track.audio)]))];
}

export function mapNarrationTime(from, to, time) {
 const clamp = value => Math.max(to.audioStart, Math.min(to.audioEnd, value));
 if (from === to) return clamp(time);
 const row = from.records.find(r => time >= r.start && time < r.end);
 const target = row && to.records.find(r => r.id === row.id && Number.isFinite(r.start) && r.end > r.start);
 if (target) return clamp(target.start + (time - row.start) / (row.end - row.start) * (target.end - target.start));
 return clamp(to.audioStart + (time - from.audioStart) / (from.audioEnd - from.audioStart) * (to.audioEnd - to.audioStart));
}
