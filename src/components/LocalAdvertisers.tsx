import {useState} from 'react';
import {adScheduler} from '../lib/adScheduler';
const fold=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export default function LocalAdvertisers(){
  const [query,setQuery]=useState('');
  const [open,setOpen]=useState(false);
  const items=adScheduler.getCatalog();
  const paused=items.filter(a=>!a.enabled).length;
  const precise=items.filter(a=>a.locationStatus==='direccion_documentada').length;
  const streets=items.filter(a=>a.locationStatus==='calle_documentada').length;
  const filtered=items.filter(a=>fold(a.name+' '+a.category+' '+a.address+' '+(a.id==='la_plaza_tapas'?'La Plaza Tapas':'')).includes(fold(query.trim()))).sort((a,b)=>a.name.localeCompare(b.name,'es'));
  return <details onToggle={e=>setOpen(e.currentTarget.open)} className="bg-white/[0.03] rounded-2xl border border-white/10 p-4">
    <summary className="cursor-pointer font-semibold text-sm">Comercios de Utrera · {items.length} reseñas</summary>
    <p className="text-xs text-white/60 mt-2">{precise} direcciones publicadas · {streets} calles localizadas · {items.length-precise-streets} pendientes de contraste · {paused} cuñas pausadas</p>
    {open&&<div className="mt-3 space-y-3">
      <label className="text-xs text-white/70 block" htmlFor="local-business-search">Buscar por comercio, calle o actividad</label>
      <input id="local-business-search" className="w-full rounded-lg bg-white/10 p-2 text-sm text-white border border-white/15" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Ej. María Auxiliadora"/>
      <p className="text-xs text-white/50">{filtered.length} resultados · actualización documental del 11/12/2026. Confirma la apertura antes de desplazarte.</p>
      <div className="max-h-[28rem] overflow-auto space-y-2 pr-1">
      {filtered.map(a=><article key={a.id} className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
        <p className="text-sm font-semibold">{a.name}</p><p className="text-xs text-white/60">{a.enabled?a.category:'Ficha en revisión · no se emite'}</p>
        <p className="text-sm mt-1">{a.address}</p>
        <p className="text-[11px] text-white/50">{a.locationStatus==='direccion_documentada'?'Dirección publicada':a.locationStatus==='calle_documentada'?'Calle localizada · número por confirmar':'Ubicación exacta pendiente'}</p>
        {a.locationEvidence&&<p className="text-[11px] text-white/60 mt-1">{a.locationEvidence}</p>}
        <div className="flex flex-wrap gap-3 mt-2 text-xs">
          {a.locationStatus!=='revision_pendiente'&&<a href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(a.name+' '+a.address)} target="_blank" rel="noopener noreferrer" className="text-indigo-200 underline">Cómo llegar</a>}
          {a.locationSource&&<a href={a.locationSource} target="_blank" rel="noopener noreferrer" className="text-indigo-200 underline">{a.locationStatus==='revision_pendiente'?'Fuente de revisión':'Fuente de ubicación'}</a>}
          {a.enabled&&a.sourceUrl&&<a href={a.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-white/60 underline">Referencia comercial</a>}
        </div>
      </article>)}
      {!filtered.length&&<p className="text-xs text-white/60">No se han encontrado establecimientos.</p>}
      </div>
      <p className="text-[11px] text-white/50">Reseñas informativas no patrocinadas. Las direcciones son datos publicados y no verificaciones presenciales. Las fichas con actividad dudosa quedan fuera de emisión.</p>
    </div>}
  </details>;
}
