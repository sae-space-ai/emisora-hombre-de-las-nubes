export type AgendaDetail = {day:string;time:string;label:string;from:boolean;source?:string;url?:string};
export type NewsItem = { title: string; summary: string; source: string; url: string; publishedAt: string; municipality: string; platform: 'web' | 'youtube' | 'facebook'; verified: boolean; storyId: string; relatedSources?: {source:string;url:string;platform:string}[]; agenda?:AgendaDetail[] };
export const NEWS_INTERVAL_MS = 15 * 60 * 1000;
export const NEWS_MIN_SECONDS = 300;
export const NEWS_TARGET_SECONDS = 330;
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const local = ['utrera','guadalema de los quintero','trajano','pinzon','los molares','el coronil','los palacios y villafranca','las cabezas de san juan','el palmar de troya'];

// An editorial frame is an interpretation, never an additional reported fact.
// The headline and factual paragraph remain attributable to their publishing source.
type Theme = 'culture' | 'community' | 'economy' | 'public' | 'education' | 'sport' | 'safety' | 'general';
const themes: Record<Theme,{lead:string; reflections:string[]}> = {
  culture: {lead:'La cultura ocupa ahora nuestra atención.',reflections:[
    'La cultura no es únicamente el acontecimiento que se anuncia; es también la posibilidad de reconocer una memoria compartida y de transmitirla.',
    'No se agota la significación de la cultura en una cita del calendario. Su valor reside también en el encuentro entre memoria, creación y comunidad.']},
  community: {lead:'Nos detenemos en la vida de nuestra comunidad.',reflections:[
    'La vida común no se construye solamente con grandes acontecimientos. Se construye con la participación, con la presencia y con la atención al otro.',
    'No basta con que una actividad figure en una agenda. Importa que el ciudadano encuentre en ella una ocasión de encuentro, de participación y de pertenencia.']},
  economy: {lead:'En el ámbito económico y del desarrollo territorial, prestamos atención a los hechos.',reflections:[
    'El desarrollo no debe medirse exclusivamente por las cifras. Debe atender también a las oportunidades que se abren y a la responsabilidad con la que se administran los recursos.',
    'No es suficiente anunciar una oportunidad; importa conocer sus condiciones, sus destinatarios y el modo en que puede llegar a la ciudadanía.']},
  public: {lead:'Volvemos la mirada hacia la esfera de lo público.',reflections:[
    'La gestión pública no se mide solo por la decisión que se anuncia, sino por la claridad con que se explica y por la responsabilidad con que se lleva a término.',
    'Donde hay una decisión pública, debe haber información comprensible. Donde hay información, debe quedar también espacio para la comprobación y el seguimiento.']},
  education: {lead:'La educación merece un lugar propio en la actualidad de nuestra comarca.',reflections:[
    'Educar no es únicamente transmitir conocimientos. Es crear condiciones para que la persona pueda comprender, participar y decidir con responsabilidad.',
    'No se reduce la educación a sus instrumentos ni a sus resultados inmediatos; importa, ante todo, la persona a cuyo servicio están.']},
  sport: {lead:'Pasamos a la actualidad deportiva.',reflections:[
    'El deporte no se agota en la clasificación ni en el resultado. También constituye un espacio de disciplina, convivencia y esfuerzo.',
    'Junto al resultado de la competición, conviene no perder de vista el trabajo, la constancia y la dimensión comunitaria del deporte.']},
  safety: {lead:'En materia de seguridad y sucesos, la precisión exige especial atención.',reflections:[
    'La información responsable exige distinguir los hechos comunicados de aquello que todavía no ha sido esclarecido.',
    'Ante una noticia de esta naturaleza, corresponde informar con rigor, sin anticipar responsabilidades ni sustituir la comprobación por la conjetura.']},
  general: {lead:'Otra información de interés para nuestra comarca nos reclama atención.',reflections:[
    'No confundamos la rapidez con el conocimiento. Informar exige atender a los hechos, conservar sus fuentes y hacer posible su comprobación.',
    'La actualidad no debe convertirse en una mera sucesión de titulares. Cada hecho merece ser conocido en sus propios términos y contrastado con su fuente.']},
};
function themeFor(title:string):Theme {
  const t=normalize(title);
  if(/\b(incendio|accidente|detenid|fallec|delito|agresi|emergencia|robo|suceso|violencia|herid)/.test(t))return 'safety';
  if(/\b(ayudas|leader|subvencion|empleo|econom|empres|inversion|presupuesto|comercio|financiacion|agricultura)/.test(t))return 'economy';
  if(/\b(colegio|instituto|educaci|alumn|escolar|docente|formacion|universidad)/.test(t))return 'education';
  if(/\b(deporte|futbol|baloncesto|atletismo|maraton|competicion|torneo|liga)/.test(t))return 'sport';
  if(/\b(concierto|teatro|musica|flamenco|exposicion|libro|arte|patrimonio|festival|pintura)/.test(t))return 'culture';
  if(/\b(navidad|belen|hermandad|solidari|fiesta|zambomba|mercadillo|asociacion|eucaristia|besamanos|procesion)/.test(t))return 'community';
  if(/\b(ayuntamiento|pleno|municipal|servicio|obras|trafico|carretera|transporte|alumbrado|salud|hospital|centro de salud)/.test(t))return 'public';
  return 'general';
}
const ends = (s: string) => /[.!?…]$/.test(s) ? s : s+'.';
const clean = (s:string) => s.replace(/\s+/g,' ').trim();
const leads:Record<Theme,string[]> = {
  culture:['La cultura ocupa ahora nuestra atención.','En el espacio de la creación artística, encontramos otra noticia que merece nuestra atención.','La mirada hacia nuestra actualidad cultural nos conduce a un nuevo acontecimiento.'],
  community:['Nos detenemos en la vida de nuestra comunidad.','En el tejido cotidiano de nuestro pueblo, también tienen lugar noticias que hablan de la vida compartida.','La actualidad local nos devuelve ahora al ámbito de las tradiciones y de la convivencia.'],
  economy:['En el ámbito económico y del desarrollo territorial, prestamos atención a los hechos.','La actualidad económica de nuestra comarca merece igualmente una consideración detenida.','Nos acercamos a otra información vinculada al desarrollo de nuestro territorio.'],
  public:['Volvemos la mirada hacia la esfera de lo público.','En el ámbito de los servicios y de las instituciones, conviene detenerse en esta información.','Prestamos ahora atención a una noticia relativa a la gestión de la vida común.'],
  education:['La educación merece un lugar propio en la actualidad de nuestra comarca.','Nos acercamos a otra información que concierne al ámbito educativo.','De la actualidad educativa recogemos la siguiente información.'],
  sport:['Pasamos a la actualidad deportiva.','En el ámbito deportivo, encontramos otra noticia de interés.','El deporte de nuestra comarca ocupa ahora nuestra atención.'],
  safety:['En materia de seguridad y sucesos, la precisión exige especial atención.','Recogemos ahora una información de sucesos con la cautela que exige su naturaleza.','Pasamos a otra información que requiere una exposición rigurosa de los hechos.'],
  general:['Abrimos este capítulo de la actualidad con una información que merece ser conocida.','Continuamos el examen de la actualidad de Utrera y su comarca.','Un nuevo asunto nos lleva a considerar la vida cotidiana de nuestro territorio.'],
};
export function narrateStory(item:NewsItem,index:number):string {
  const theme=themeFor(item.title);
  const frame=themes[theme];
  const lead=leads[theme][index%leads[theme].length];
  const title=ends(clean(item.title));
  let summary=clean(item.summary);
  const credit=summary.search(/\s+(?:Fotografías?|Créditos fotográficos|Foto:|Imagen:)(?:\s|:)/i);
  if(credit>35) summary=summary.slice(0,credit).trim();
  if (normalize(summary).startsWith(normalize(clean(item.title)))) summary=summary.slice(clean(item.title).length).replace(/^[\s.,;:–-]+/,'');
  const sameTitle=normalize(clean(item.summary)).replace(/[.!?…]+$/,'')===normalize(clean(item.title)).replace(/[.!?…]+$/,'');
  const attribution=item.platform==='youtube' ? `${item.source} ha publicado hoy un vídeo con este titular: ${title}` : `Según informa ${item.source}: ${title}`;
  const detail=summary&&!sameTitle ? `${item.platform==='youtube'?'De acuerdo con la descripción facilitada por el canal':'El medio aporta estos detalles'}: ${ends(summary)}` : '';
  const related=item.relatedSources?.length ? 'También figura información relacionada en '+[...new Set(item.relatedSources.map(r=>r.source))].join(', ')+'.' : '';
  const agenda=item.agenda?.filter(e=>/^(?:lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo) [1-9][0-9]?$/.test(e.day)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)&&e.label?.trim()).slice(0,6)||[];
  const bySource=new Map<string,AgendaDetail[]>();
  for(const e of agenda){const source=e.source||item.source;bySource.set(source,[...(bySource.get(source)||[]),e]);}
  const schedule=[...bySource].map(([source,events])=>{
    const groups=new Map<string,AgendaDetail[]>();
    for(const e of events)groups.set(e.day,[...(groups.get(e.day)||[]),e]);
    const sections=[...groups].map(([day,entries])=>'Para el '+day+', '+entries.map(e=>(e.from?'desde las ':'a las ')+e.time+', '+e.label.replace(/^[A-ZÁÉÍÓÚÑ]/,c=>c.toLocaleLowerCase('es-ES'))).join('; además, ')+'.');
    return 'En la programación que recoge '+source+', conviene atender a sus referencias concretas de día, hora y actividad. '+sections.join(' ');
  }).join(' ');
  // Reflections are visibly and audibly separated from sourced facts.
  const editorial=['Desde nuestra perspectiva editorial: ','Como reflexión editorial, cabe señalar lo siguiente. ','Nuestra lectura editorial de esta información es la siguiente. '][index%3]+frame.reflections[index%frame.reflections.length];
  return [lead,attribution,detail,related,schedule,editorial].filter(Boolean).join(' ');
}
export function buildLocalBulletin(items: NewsItem[], now = Date.now(), wordsPerMinute = 145) {
  if (!Number.isFinite(wordsPerMinute) || wordsPerMinute <= 0) throw new Error('Invalid speech rate');
  const seen = new Set<string>();
  const day = (t: number) => new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
  const selected = items.filter(x => {
    const t = Date.parse(x.publishedAt);
    return x.verified === true && Number.isFinite(t) && t <= now && day(t) === day(now) && local.includes(normalize(x.municipality)) && !!x.source.trim() && !!x.summary.trim() && !!x.storyId.trim() && /^https:\/\//i.test(x.url);
  }).sort((a,b) => Number(normalize(b.municipality)==='utrera')-Number(normalize(a.municipality)==='utrera') || Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).filter(x => {
    const key = normalize(x.storyId);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  const date=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',day:'numeric',month:'long',year:'numeric'}).format(now);
  const script = ['Radio El Hombre de las Nubes. Boletín de Utrera y su comarca, '+date+'. Nos acercamos a la actualidad con una convicción: informar no es acumular palabras, sino dar cuenta de los hechos, de sus fuentes y de su significación para la vida común.', ...selected.map(narrateStory), 'Hasta aquí nuestro informativo. Las fuentes permanecen disponibles para su lectura y comprobación. Continuamos con música.'].join('\n\n');
  const estimatedSeconds = Math.ceil(script.trim().split(/\s+/).length * 60 / wordsPerMinute);
  return {script, sources:selected, estimatedSeconds, meetsMinimum:estimatedSeconds >= NEWS_MIN_SECONDS, status: selected.length === 0 ? 'empty' : estimatedSeconds < NEWS_MIN_SECONDS ? 'insufficient' : 'ready'};
}
