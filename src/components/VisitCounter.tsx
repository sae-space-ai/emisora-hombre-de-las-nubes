export default function VisitCounter({total,error}:{total:number|null;error:boolean}){
  return <div className="inline-flex items-center gap-2 rounded-full border border-purple-400/25 bg-purple-500/10 px-3 py-1.5 text-xs text-purple-200" aria-label="Contador de visitas acumuladas">
    <span aria-hidden="true">👥</span>
    <span className="text-purple-200/80">Visitas</span>
    <strong className="tabular-nums text-white">{total===null?(error?'No disponible':'…'):new Intl.NumberFormat('es-ES').format(total)}</strong>
  </div>;
}
