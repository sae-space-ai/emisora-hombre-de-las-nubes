/**
 * StationHeader - Cabecera con indicador EN VIVO
 */

import VisitCounter from './VisitCounter';
import { useRadioStore } from '../store/useRadioStore';
import { getCurrentDayName, getCurrentTimeString } from '../lib/scheduler';

export default function StationHeader({ online = true, loading = false, visits }: { online?: boolean; loading?: boolean; visits:{total:number|null;error:boolean} }) {
  const { isPlaying, isTTSPlaying, catalog, tracksPlayedCount } = useRadioStore();
  const isLive = isPlaying || isTTSPlaying;

  return (
    <header className="relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-r from-purple-900/20 via-indigo-900/20 to-purple-900/20"></div>
      <div className="relative px-4 py-5 md:px-8 md:py-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-12 h-12 md:w-14 md:h-14 rounded-2xl bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-purple-500/30">
                <span className="text-2xl md:text-3xl">☁️</span>
              </div>
              {isLive && (
                <div className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-red-500 animate-pulse border-2 border-slate-900"></div>
              )}
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold bg-gradient-to-r from-purple-200 via-pink-200 to-amber-200 bg-clip-text text-transparent leading-tight">
                El Hombre de las Nubes
              </h1>
              <p className="text-xs md:text-sm text-purple-300/60 font-medium">
                Radio Autónoma 24/7 • Prof. Manuel Gago Fernández
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-3 md:gap-4">
            <VisitCounter {...visits}/>
            <div className="flex flex-col items-start gap-1">
              <div role="status" aria-label="Estado de conexión de la emisora" className={`flex items-center gap-2 px-3 py-1.5 rounded-full border transition-all ${online ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-amber-500/10 border-amber-500/30 text-amber-300'}`}>
                <div className={`w-2 h-2 rounded-full ${online ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`}></div>
                <span className="text-xs font-bold tracking-wider">{online ? 'ONLINE' : 'SIN CONEXIÓN'}</span>
              </div>
              <span className={`text-[11px] font-medium ${isLive ? 'text-red-300' : 'text-white/60'}`}>
                {isLive ? '● EN VIVO · Audio activo' : loading ? 'Preparando programación' : 'Audio listo · pulsa para escuchar'}
              </span>
            </div>

            <div className="hidden md:flex items-center gap-2 text-xs text-white/40">
              <span className="font-mono">{getCurrentTimeString()}</span>
              <span>•</span>
              <span>{getCurrentDayName()}</span>
            </div>

            <div className="hidden sm:flex items-center gap-2 text-xs text-white/30">
              <span>🎧 {tracksPlayedCount}/{catalog.length}</span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
