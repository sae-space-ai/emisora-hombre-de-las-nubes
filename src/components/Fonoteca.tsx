import { poeticCredit } from '../lib/poeticCredits';
import { useMemo, useState } from 'react';
import { AudiusTrack, formatDuration, getStreamUrl } from '../lib/audius';

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export default function Fonoteca({ tracks }: { tracks: AudiusTrack[] }) {
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('');
  const [limit, setLimit] = useState(30);
  const [poetryOnly, setPoetryOnly] = useState(false);
  const genres = useMemo(() => [...new Set(tracks.map(t => t.genre).filter(Boolean))].sort(), [tracks]);
  const filtered = useMemo(() => {
    const words = normalize(query).trim().split(/\s+/).filter(Boolean);
    return [...new Map(tracks.map(t => [t.id, t])).values()].filter(t =>
      (!poetryOnly || !!poeticCredit(t.id)) && (!genre || t.genre === genre) && words.every(w => normalize([t.title,t.genre,t.tags,t.description,poeticCredit(t.id)].filter(Boolean).join(' ')).includes(w)));
  }, [tracks, query, genre, poetryOnly]);
  function exportCatalog() {
    const blob = new Blob([JSON.stringify(filtered.map(t => ({id:t.id,title:t.title,genre:t.genre,duration:t.duration,permalink:t.permalink,poeticCredit:poeticCredit(t.id)})),null,2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download='fonoteca.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  return <section className="rounded-3xl border border-white/10 bg-white/5 p-5 space-y-4">
    <h2 className="text-xl font-semibold">Fonoteca musical</h2>
    <div className="flex flex-wrap gap-2">
      <input aria-label="Buscar composiciones" placeholder="Título, género, descripción..." value={query} onChange={e=>{setQuery(e.target.value);setLimit(30)}} className="flex-1 min-w-0 rounded-lg bg-slate-900 p-3 border border-white/20"/>
      <select aria-label="Género" value={genre} onChange={e=>{setGenre(e.target.value);setLimit(30)}} className="rounded-lg bg-slate-900 p-3"><option value="">Todos los géneros</option>{genres.map(g=><option key={g}>{g}</option>)}</select>
      <button aria-pressed={poetryOnly} onClick={()=>{setPoetryOnly(v=>!v);setLimit(30)}} className="rounded-lg bg-white/10 px-4 py-2">Legado po?tico de Pilar Fern?ndez Reina</button>
      <button onClick={exportCatalog} className="rounded-lg bg-indigo-700 px-4 py-2">Exportar JSON</button>
    </div>
    <p aria-live="polite" className="text-sm text-white/70">{filtered.length} composiciones encontradas</p>
    <ul className="divide-y divide-white/10">{filtered.slice(0,limit).map(t=><li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div><p>{t.title}</p><p className="text-sm text-white/60">{t.genre} · {formatDuration(t.duration)}</p>{poeticCredit(t.id) && <p className="text-xs text-amber-200">{poeticCredit(t.id)}</p>}</div><a className="text-indigo-200 underline" href={getStreamUrl(t.id)} target="_blank" rel="noopener noreferrer">Escuchar en otra pestaña</a></li>)}</ul>
    {!filtered.length && <p>No hay resultados.</p>}
    {limit<filtered.length && <button className="rounded-lg bg-white/10 p-3" onClick={()=>setLimit(n=>n+30)}>Mostrar más</button>}
  </section>;
}
