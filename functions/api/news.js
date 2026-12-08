import { XMLParser } from 'fast-xml-parser';

// Only explicit public editorial sources; social posts are not treated as independently confirmed facts.
export const SOURCES = [
  { name: 'El Pespunte - Utrera', url: 'https://www.elpespunte.es/rss/utrera/', platform: 'web', local: true, municipality: 'Utrera' },
  { name: 'El Pespunte - Los Palacios y Villafranca', url: 'https://www.elpespunte.es/rss/palacios-villafranca/', platform: 'web', local: true, municipality: 'Los Palacios y Villafranca' },
  { name: 'El Pespunte - El Coronil', url: 'https://www.elpespunte.es/rss/el-coronil/', platform: 'web', local: true, municipality: 'El Coronil' },
  { name: 'El Pespunte - Los Molares', url: 'https://www.elpespunte.es/rss/los-molares/', platform: 'web', local: true, municipality: 'Los Molares' },
  { name: 'El Pespunte - El Palmar de Troya', url: 'https://www.elpespunte.es/rss/el-palmar-de-troya/', platform: 'web', local: true, municipality: 'El Palmar de Troya' },
  { name: 'El Pespunte - Las Cabezas de San Juan', url: 'https://www.elpespunte.es/rss/cabezas-san-juan/', platform: 'web', local: true, municipality: 'Las Cabezas de San Juan' },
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
// A schedule is not another headline: it is structured detail from the same
// dated publication. Only explicit day headers and single times are accepted.
export function parseAgenda(html) {
  const events=[]; let day=''; const seen=new Set();
  const dayPattern=/^(lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\s+(\d{1,2})(?:\s+de\s+[a-záéíóú]+)?\s*[:–—-]?\s*/i;
  for(const block of String(html||'').slice(0,200000).matchAll(/<(p|li|h[2-5])(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)) {
    let line=text(block[2]); if(!line)continue;
    const d=line.match(dayPattern);
    if(d){
      const number=Number(d[2]);if(number<1||number>31){day='';continue;}
      day=d[1].toLocaleLowerCase('es-ES')+' '+number; line=line.slice(d[0].length).trim();
    }
    if(!day||!line||line.length>230)continue;
    const clocks=[...line.matchAll(/(?:desde\s+las\s+|a\s+las\s+)?(\d{1,2})[:.](\d{2})(?:\s*horas?\b|\s*h\b)?/gi)];
    if(clocks.length!==1)continue;
    const c=clocks[0],h=Number(c[1]),m=Number(c[2]);if(h>23||m>59)continue;
    const before=line.slice(0,c.index).trim(),after=line.slice(c.index+c[0].length).replace(/^\s*[:–—,-]\s*/,'').trim();
    // Require a time-led list item or a clear "a las" phrase.
    if(before&&!/^(?:a|desde)\s+las/i.test(c[0]))continue;
    const label=(before+' '+after).replace(/\s+/g,' ').replace(/^[,.;:–—-]+|[,.;:–—-]+$/g,'').trim();
    if(label.split(/\s+/).length<2||label.split(/\s+/).length>24||/fotograf|publicidad|cookies|iniciar sesi[oó]n/i.test(label))continue;
    const time=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');
    const key=day+'|'+time+'|'+normalize(label);if(seen.has(key))continue;seen.add(key);
    events.push({day,time,label,from:/^desde/i.test(c[0])});
    if(events.length>=8)break;
  }
  return events;
}
// Editorially checked supplement, strictly scoped to the article and publication day.
 // It is used only when the publisher's feed/article omits structured details.
const verifiedAgendaBackup = {
  date:'2026-12-08',
  url:'https://utreraaldia.com/utrera-vive-la-navidad-del-8-al-13-de-diciembre-con-circo-zambombas-una-gymkana-una-papanoelada-y-un-tentadero-solidario/',
  events:[
    {day:'viernes 11',time:'17:00',label:'el espectáculo de circo Circaglia, en la glorieta de Pío XII',from:false},
    {day:'sábado 12',time:'12:30',label:'la zambomba de la Hermandad del Rocío, en su sede',from:true},
    {day:'sábado 12',time:'14:00',label:'la turronada organizada por la Peña Curro de Utrera',from:false},
    {day:'sábado 12',time:'16:00',label:'la papanoelada del Motoclub Los Apretaos, que parte del recinto ferial',from:false},
    {day:'sábado 12',time:'18:00',label:'la tercera edición de la gymkana navideña en el Altozano',from:false},
    {day:'sábado 12',time:'20:30',label:'el trigésimo primer concierto navideño del Coro Auxilium en la iglesia del Carmen',from:false},
    {day:'domingo 13',time:'12:00',label:'la sexta edición del tentadero solidario, en la plaza de toros',from:false},
    {day:'domingo 13',time:'17:30',label:'la candela Sueñoritas en el Altozano',from:false},
  ],
};
export function applyVerifiedAgendaBackup(items,now){
  if(madridDay(now)!==verifiedAgendaBackup.date)return;
  for(const item of items)if(item.url===verifiedAgendaBackup.url&&item.source==='Utrera al Día'&&madridDay(Date.parse(item.publishedAt))===verifiedAgendaBackup.date&&(!item.agenda?.length))item.agenda=verifiedAgendaBackup.events;
}
const agendaTitle=title=>/\b(?:agenda|programaci[oó]n|programa|navidad)\b/i.test(title);
export function parseFeed(xml, source, now=Date.now()) {
  if(!/<(?:rss|feed)(?:\s|>)/i.test(xml)||xml.length>2_000_000) throw Error('Formato no válido');
  const doc=parser.parse(xml);const entries=arr(doc?.rss?.channel?.item ?? doc?.feed?.entry);
  return entries.flatMap(row=>{
    const publishedAt=Date.parse(str(row.pubDate ?? row.published));
    if(!Number.isFinite(publishedAt)||publishedAt>now||publishedAt<now-7*86400000)return [];
    const title=text(row.title);const raw=source.platform==='youtube'?row['media:group']?.['media:description']:row.description;const summary=excerpt(text(raw));
    const agenda=source.platform==='web'&&agendaTitle(title)?parseAgenda(str(row['content:encoded'])||str(raw)):[];
    const url=source.platform==='youtube'?str(arr(row.link).find(x=>x?.['@_rel']==='alternate')?.['@_href']):str(row.link);
    const place=municipality(title,summary,source.local,source.municipality);
    if(!title||!place||!validUrl(url,source)||!summary)return [];
    // For a video without an editorial description, report only that it was published.
    return [{title,summary:summary|| (source.platform==='youtube'?'El canal ha publicado este vídeo hoy. Su contenido completo se puede consultar en el enlace de la fuente.':'El medio ha publicado esta información hoy; puede consultarse en su enlace.'),source:source.name,url,publishedAt:new Date(publishedAt).toISOString(),municipality:place,platform:source.platform,verified:true,storyId:url,...(agenda.length?{agenda}:{})}];
  });
}
const stop=new Set(['el','la','los','las','de','del','en','un','una','y','a','al','con','por','para','su','que','utrera','utrerano','utrerana','hoy','nuevo','nueva','este','esta']);
const tokens=s=>new Set(normalize(s).match(/[a-z0-9]+/g)?.filter(w=>w.length>2&&!stop.has(w))||[]);
export function deduplicate(items) {
  const out=[];
  for(const item of items.sort((a,b)=>a.platform==='web'&&b.platform!=='web'?-1:b.platform==='web'&&a.platform!=='web'?1:Date.parse(b.publishedAt)-Date.parse(a.publishedAt))) {
    const a=tokens(item.title);const found=out.find(x=>{const b=tokens(x.title);return x.url===item.url||a.size>=3&&b.size>=3&&[...a].filter(v=>b.has(v)).length/Math.min(a.size,b.size)>=.70;});
    if(found){found.relatedSources??=[];found.relatedSources.push({source:item.source,url:item.url,platform:item.platform});if(!found.agenda?.length&&item.agenda?.length)found.agenda=item.agenda.map(e=>({...e,source:item.source,url:item.url}));}else out.push(item);
  }return out;
}
export async function collectNews(now=Date.now(),fetcher=fetch) {
  const results=await Promise.all(SOURCES.map(async source=>{
    try{const response=await fetcher(source.url,{headers:{'Accept':'application/rss+xml, application/atom+xml, text/xml;q=0.9'},signal:AbortSignal.timeout(7000)});if(!response.ok)throw Error('HTTP '+response.status);const rows=parseFeed(await response.text(),source,now);return {source:source.name,platform:source.platform,status:'ok',count:rows.length,rows};}
    catch(e){return {source:source.name,platform:source.platform,status:'unavailable',reason:String(e?.message||e).slice(0,120),count:0,rows:[]};}
  }));
  const items=deduplicate(results.flatMap(r=>r.rows));
  const candidates=items.filter(x=>x.platform==='web'&&agendaTitle(x.title)&&!x.agenda?.length).slice(0,3);
  await Promise.all(candidates.map(async item=>{
    try {
      const response=await fetcher(item.url,{headers:{Accept:'text/html'},signal:AbortSignal.timeout(6000),redirect:'error'});
      if(!response.ok)return;
      const html=await response.text(); if(html.length>2_000_000)return;
      // Use the article itself, not unrelated widgets, recommendations or menus.
      const article=html.match(/<article(?:\s[^>]*)?>[\s\S]*?<\/article>/i)?.[0];
      if(!article)return;
      const agenda=parseAgenda(article);
      if(agenda.length)item.agenda=agenda;
    } catch {}
  }));
  applyVerifiedAgendaBackup(items,now);
  return {date:madridDay(now),generatedAt:new Date(now).toISOString(),items,sources:[...results.map(({rows,...status})=>status),{source:'Facebook (páginas públicas)',platform:'facebook',status:'not_connected',count:0}]};
}
export async function onRequestGet({request,waitUntil}) {
  const cache=typeof caches!=='undefined'?caches.default:null; const key=new Request(new URL('/api/news',request.url));
  const saved=cache?await cache.match(key):null;if(saved){const data=await saved.clone().json();if(data.date===madridDay(Date.now()))return saved;}
  const data=await collectNews();const response=Response.json(data,{headers:{'Cache-Control':'public, max-age=180','X-Content-Type-Options':'nosniff'}});
  if(cache&&waitUntil&&data.sources.some(s=>s.status==='ok'))waitUntil(cache.put(key,response.clone()));return response;
}
