export type NewsItem = { title: string; summary: string; source: string; url: string; publishedAt: string; municipality: string; platform: 'web' | 'youtube' | 'facebook'; verified: boolean; storyId: string; relatedSources?: {source:string;url:string;platform:string}[] };
export const NEWS_INTERVAL_MS = 15 * 60 * 1000;
export const NEWS_MIN_SECONDS = 300;
export const NEWS_TARGET_SECONDS = 330;
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const local = ['utrera','guadalema de los quintero','trajano','pinzon','los molares','el coronil','los palacios y villafranca','las cabezas de san juan','el palmar de troya'];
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
  const script = ['Radio El Hombre de las Nubes. Informativo de Utrera y comarca.', ...selected.map(x => 'Según '+x.source+'. '+x.title+'. '+x.summary+(x.relatedSources?.length ? ' Información relacionada: '+x.relatedSources.map(r=>r.source).join(', ')+'.' : '')), 'Hasta aquí nuestro informativo.'].join('\n\n');
  const estimatedSeconds = Math.ceil(script.trim().split(/\s+/).length * 60 / wordsPerMinute);
  return {script, sources:selected, estimatedSeconds, meetsMinimum:estimatedSeconds >= NEWS_MIN_SECONDS, status: selected.length === 0 ? 'empty' : estimatedSeconds < NEWS_MIN_SECONDS ? 'insufficient' : 'ready'};
}
