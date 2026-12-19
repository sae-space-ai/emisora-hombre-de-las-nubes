export type AgendaDetail = {day:string;time:string;label:string;from:boolean;source?:string;url?:string};
export type NewsItem = { title: string; summary: string; source: string; url: string; publishedAt: string; municipality: string; platform: 'web' | 'youtube' | 'facebook'; verified: boolean; storyId: string; relatedSources?: {source:string;url:string;platform:string}[]; agenda?:AgendaDetail[] };
export const NEWS_INTERVAL_MS = 15 * 60 * 1000;
export const NEWS_PREFETCH_MS = 90_000;
export const NEWS_RECOVERY_MS = 300_000;
export const currentNewsSlot = (now: number) => Math.floor(now / NEWS_INTERVAL_MS);
export function newsSlotDue(now: number, preparedSlot: number, emittedSlot: number): boolean {
  return preparedSlot === currentNewsSlot(now) && preparedSlot !== emittedSlot &&
    now % NEWS_INTERVAL_MS < NEWS_RECOVERY_MS;
}
export function newsFetchSlot(now: number, preparedSlot: number, emittedSlot: number): number | null {
  const slot = currentNewsSlot(now);
  const phase = now % NEWS_INTERVAL_MS;
  if (phase < NEWS_RECOVERY_MS && preparedSlot !== slot && emittedSlot !== slot) return slot;
  if (phase >= NEWS_INTERVAL_MS - NEWS_PREFETCH_MS && preparedSlot !== slot+1 && emittedSlot !== slot+1) return slot+1;
  return null;
}
export function newsReservesVoice(now: number, preparedSlot: number, emittedSlot: number, guardMs: number): boolean {
  const phase = now % NEWS_INTERVAL_MS;
  return phase >= NEWS_INTERVAL_MS - guardMs ||
    (currentNewsSlot(now) !== emittedSlot && (phase < 60_000 || newsSlotDue(now, preparedSlot, emittedSlot)));
}
export const NEWS_MIN_SECONDS = 300;
export const NEWS_TARGET_SECONDS = 330;
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const local = ['utrera'];

const ends = (s: string) => /[.!?…]$/.test(s) ? s : s+'.';
const clean = (s:string) => s.replace(/\s+/g,' ').trim();
export function narrateStory(item:NewsItem,index:number):string {
  const title=ends(clean(item.title));
  let summary=clean(item.summary);
  const credit=summary.search(/\s+(?:Fotografías?|Créditos fotográficos|Foto:|Imagen:)(?:\s|:)/i);
  if(credit>35) summary=summary.slice(0,credit).trim();
  if (normalize(summary).startsWith(normalize(clean(item.title)))) summary=summary.slice(clean(item.title).length).replace(/^[\s.,;:–-]+/,'');
  const sameTitle=normalize(clean(item.summary)).replace(/[.!?…]+$/,'')===normalize(clean(item.title)).replace(/[.!?…]+$/,'');
  const attribution=item.platform==='youtube' ? `${item.source} ha publicado un vídeo con este titular: ${title}` : `Según informa ${item.source}: ${title}`;
  const detail=summary&&!sameTitle ? `${item.platform==='youtube'?'De acuerdo con la descripción facilitada por el canal':'El medio aporta estos detalles'}: ${ends(summary)}` : '';
  const related=item.relatedSources?.length ? 'También figura información relacionada en '+[...new Set(item.relatedSources.map(r=>r.source))].join(', ')+'.' : '';
  const agenda=item.agenda?.filter(e=>/^(?:lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo) [1-9][0-9]?$/.test(e.day)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)&&e.label?.trim()).slice(0,8)||[];
  const bySource=new Map<string,AgendaDetail[]>();
  for(const e of agenda){const source=e.source||item.source;bySource.set(source,[...(bySource.get(source)||[]),e]);}
  const schedule=[...bySource].map(([source,events])=>{
    const groups=new Map<string,AgendaDetail[]>();
    for(const e of events)groups.set(e.day,[...(groups.get(e.day)||[]),e]);
    const sections=[...groups].map(([day,entries])=>'Para el '+day+', '+entries.map(e=>(e.from?'desde las ':'a las ')+e.time+', '+e.label.replace(/^[A-ZÁÉÍÓÚÑ]/,c=>c.toLocaleLowerCase('es-ES'))).join('; además, ')+'.');
    return 'En la programación que recoge '+source+', conviene atender a sus referencias concretas de día, hora y actividad. '+sections.join(' ');
  }).join(' ');
  return [attribution,detail,related,schedule].filter(Boolean).join(' ');
}
function upcomingAgenda(item:NewsItem,now:number):AgendaDetail[] {
  const fmt=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',weekday:'long',day:'numeric'});
  const dates=new Set(Array.from({length:7},(_,i)=>normalize(fmt.format(now+(i+1)*86400000)).replace(/,/g,'')));
  return (item.agenda||[]).filter(e=>dates.has(normalize(e.day)));
}
function futureHeadline(item:NewsItem,now:number):boolean {
  const title=normalize(item.title);
  if(!/\b(celebrara|presentado|presentara|recorrera|tendra lugar|acogera|se celebrara)\b/.test(title))return false;
  const fmt=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',day:'numeric',month:'long'});
  return Array.from({length:7},(_,i)=>normalize(fmt.format(now+(i+1)*86400000))).some(d=>{const [n,,month]=d.split(' ');return new RegExp('\\b'+n+'\\s+(?:de\\s+)?'+month+'\\b').test(title);});
}
export function buildLocalBulletin(items: NewsItem[], now = Date.now(), wordsPerMinute = 145) {
  if (!Number.isFinite(wordsPerMinute) || wordsPerMinute <= 0) throw new Error('Invalid speech rate');
  const seen = new Set<string>();
  const day = (t: number) => new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
  const selected = items.filter(x => {
    const t = Date.parse(x.publishedAt);
    return x.verified === true && Number.isFinite(t) && t <= now && (day(t) === day(now) || (t >= now-7*86400000 && (upcomingAgenda(x,now).length>0 || futureHeadline(x,now)))) && local.includes(normalize(x.municipality)) && !!x.source.trim() && !!x.summary.trim() && !!x.storyId.trim() && /^https:\/\//i.test(x.url);
  }).sort((a,b) => Number(normalize(b.municipality)==='utrera')-Number(normalize(a.municipality)==='utrera') || Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).filter(x => {
    const key = normalize(x.storyId);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  const date=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',day:'numeric',month:'long',year:'numeric'}).format(now);
  const script = ['Radio El Hombre de las Nubes. Boletín de Utrera, '+date+'. ', ...(selected.length ? [] : ['En las fuentes consultadas no hemos encontrado nuevas noticias locales que cumplan los criterios de verificación para esta edición. Volveremos a actualizar la información en el próximo cuarto de hora.']), ...selected.map((item,index)=> (day(Date.parse(item.publishedAt))===day(now)?"":"Agenda anticipada. Fuente: "+item.source+". Publicado el "+new Intl.DateTimeFormat("es-ES",{timeZone:"Europe/Madrid",dateStyle:"long"}).format(Date.parse(item.publishedAt))+". ")+((day(Date.parse(item.publishedAt))===day(now)||futureHeadline(item,now))?narrateStory(item,index):upcomingAgenda(item,now).map(e=>e.day+", "+e.time+", "+e.label+".").join(" "))), 'Hasta aquí nuestro informativo. Las fuentes permanecen disponibles para su lectura y comprobación. Continuamos con música.'].join('\n\n');
  const estimatedSeconds = Math.ceil(script.trim().split(/\s+/).length * 60 / wordsPerMinute);
  return {script, sources:selected, estimatedSeconds, meetsMinimum:estimatedSeconds >= NEWS_MIN_SECONDS, status: selected.length === 0 ? 'empty' : estimatedSeconds < NEWS_MIN_SECONDS ? 'insufficient' : 'ready'};
}
