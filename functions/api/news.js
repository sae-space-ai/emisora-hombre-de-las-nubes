import { XMLParser } from 'fast-xml-parser';

// Only explicit public editorial sources; social posts are not treated as independently confirmed facts.
export const SOURCES = [
  { name: 'Utrera Digital', url: 'https://www.utreradigital.com/web/feed/', platform: 'web', local: true },
  { name: 'Utrera al Día', url: 'https://utreraaldia.com/feed/', platform: 'web', local: true },
  { name: 'UTRERAWeb (YouTube)', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UC6bbe94H2ah1prRP_4rlO7g', platform: 'youtube', local: true },
  { name: 'Secretaría General del Ayuntamiento de Utrera (YouTube)', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UC4G2YkTwKHEemzRZnwj-2mg', platform: 'youtube', local: true },
  { name: 'RTV Los Palacios (YouTube)', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UC4b1PP-n_ONpGlSuSSDRWsg', platform: 'youtube', local: true, municipality: 'Los Palacios y Villafranca' },
  { name: 'Ayuntamiento de Las Cabezas de San Juan (YouTube)', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCo1ZkCT4vow_Rcrf0P0Xafw', platform: 'youtube', local: true, municipality: 'Las Cabezas de San Juan' },
  { name: 'El Foco de Sevilla · Los Palacios', url: 'https://lospalaciosyvillafranca.elfocodesevilla.com/feed/', platform: 'web', local: false },
  { name: 'Ayuntamiento de Utrera', url: 'https://www.utrera.org/feed/', platform: 'web', local: true },
];
const parser = new XMLParser({ignoreAttributes:false, processEntities:false, parseTagValue:false, parseAttributeValue:false});
const arr = x => x == null ? [] : Array.isArray(x) ? x : [x];
const str = x => typeof x === 'string' ? x : typeof x?.['#text'] === 'string' ? x['#text'] : '';
const latin = {'amp':'&','lt':'<','gt':'>','quot':'"','apos':"'",'nbsp':' ','hellip':'…','rsquo':'’','lsquo':'‘','rdquo':'”','ldquo':'“','aacute':'á','eacute':'é','iacute':'í','oacute':'ó','uacute':'ú','ntilde':'ñ','uuml':'ü'};
function text(value) {
  return str(value).replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(_,x)=>{
    if(x[0]==='#') {const n=x[1]?.toLowerCase()==='x'?parseInt(x.slice(2),16):parseInt(x.slice(1),10); return n>0&&n<=0x10ffff?String.fromCodePoint(n):' ';}
    return latin[x.toLowerCase()] ?? ' ';
  }).replace(/<[^>]*>/g,' ').replace(/https?:\/\/\S+/g,'').replace(/\s+/g,' ').trim();
}
const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export const madridDay = ms => new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(ms);
const places = ['Guadalema de los Quintero','Trajano','Pinzón','Los Molares','El Coronil','Los Palacios y Villafranca','Las Cabezas de San Juan','El Palmar de Troya','Utrera'];
function municipality(title, summary, local, fallback='Utrera') {
  const t=normalize(title+' '+summary);
  return places.find(p=>t.includes(normalize(p))) ?? (/utreran[oa]/.test(t)?'Utrera':local?fallback:null);
}
function validUrl(url, source) {
  try {const u=new URL(url);if(u.protocol!=='https:')return false;
    if(source.platform==='youtube')return ['www.youtube.com','youtube.com'].includes(u.hostname)&&u.pathname==='/watch'&&!!u.searchParams.get('v');
    const root=new URL(source.url).hostname.replace(/^www\./,'');return u.hostname.replace(/^www\./,'')===root;
  } catch{return false;}
}
function excerpt(s) {
  // Avoid reading full articles; preserve only the feed's public short description.
  const words=s.split(/\s+/); return words.length>55?words.slice(0,55).join(' ').replace(/[,;:]$/,'')+'…':s;
}
export function parseFeed(xml, source, now=Date.now()) {
  if(!/<(?:rss|feed)(?:\s|>)/i.test(xml)||xml.length>2_000_000) throw Error('Formato no válido');
  const doc=parser.parse(xml);const entries=arr(doc?.rss?.channel?.item ?? doc?.feed?.entry);
  return entries.flatMap(row=>{
    const publishedAt=Date.parse(str(row.pubDate ?? row.published));
    if(!Number.isFinite(publishedAt)||publishedAt>now||madridDay(publishedAt)!==madridDay(now))return [];
    const title=text(row.title);const summary=excerpt(text(source.platform==='youtube'?row['media:group']?.['media:description']:row.description));
    const url=source.platform==='youtube'?str(arr(row.link).find(x=>x?.['@_rel']==='alternate')?.['@_href']):str(row.link);
    const place=municipality(title,summary,source.local,source.municipality);
    if(!title||!place||!validUrl(url,source))return [];
    // For a video without an editorial description, report only that it was published.
    return [{title,summary:summary|| (source.platform==='youtube'?'El canal ha publicado este vídeo hoy. Su contenido completo se puede consultar en el enlace de la fuente.':'El medio ha publicado esta información hoy; puede consultarse en su enlace.'),source:source.name,url,publishedAt:new Date(publishedAt).toISOString(),municipality:place,platform:source.platform,verified:true,storyId:url}];
  });
}
const stop=new Set(['el','la','los','las','de','del','en','un','una','y','a','al','con','por','para','su','que','utrera','utrerano','utrerana','hoy','nuevo','nueva','este','esta']);
const tokens=s=>new Set(normalize(s).match(/[a-z0-9]+/g)?.filter(w=>w.length>2&&!stop.has(w))||[]);
export function deduplicate(items) {
  const out=[];
  for(const item of items.sort((a,b)=>a.platform==='web'&&b.platform!=='web'?-1:b.platform==='web'&&a.platform!=='web'?1:Date.parse(b.publishedAt)-Date.parse(a.publishedAt))) {
    const a=tokens(item.title);const found=out.find(x=>{const b=tokens(x.title);return x.url===item.url||a.size>=3&&b.size>=3&&[...a].filter(v=>b.has(v)).length/Math.min(a.size,b.size)>=.70;});
    if(found){found.relatedSources??=[];found.relatedSources.push({source:item.source,url:item.url,platform:item.platform});}else out.push(item);
  }return out;
}
export async function collectNews(now=Date.now(),fetcher=fetch) {
  const results=await Promise.all(SOURCES.map(async source=>{
    try{const response=await fetcher(source.url,{headers:{'Accept':'application/rss+xml, application/atom+xml, text/xml;q=0.9'},signal:AbortSignal.timeout(7000)});if(!response.ok)throw Error('HTTP '+response.status);const rows=parseFeed(await response.text(),source,now);return {source:source.name,platform:source.platform,status:'ok',count:rows.length,rows};}
    catch(e){return {source:source.name,platform:source.platform,status:'unavailable',count:0,rows:[]};}
  }));
  return {date:madridDay(now),generatedAt:new Date(now).toISOString(),items:deduplicate(results.flatMap(r=>r.rows)),sources:[...results.map(({rows,...status})=>status),{source:'Facebook (páginas públicas)',platform:'facebook',status:'not_connected',count:0}]};
}
export async function onRequestGet({request,waitUntil}) {
  const cache=typeof caches!=='undefined'?caches.default:null; const key=new Request(new URL('/api/news',request.url));
  const saved=cache?await cache.match(key):null;if(saved){const data=await saved.clone().json();if(data.date===madridDay(Date.now()))return saved;}
  const data=await collectNews();const response=Response.json(data,{headers:{'Cache-Control':'public, max-age=180','X-Content-Type-Options':'nosniff'}});
  if(cache&&waitUntil&&data.sources.some(s=>s.status==='ok'))waitUntil(cache.put(key,response.clone()));return response;
}
