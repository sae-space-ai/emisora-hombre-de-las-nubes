/**
 * ============================================================================
 * APLICACIÓN PRINCIPAL: RADIO EL HOMBRE DE LAS NUBES
 * ============================================================================
 * FASES 4-6: Motor de reproducción continua 24/7 con TTS, timeout de
 * seguridad, manejo de errores y UI completa.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { ContinuousAudio, readMusicClock } from './lib/continuousAudio';
import { getStreamUrl } from './lib/audius';
import { buildLocalBulletin, NEWS_INTERVAL_MS, NEWS_MIN_SECONDS, NEWS_RECOVERY_MS, currentNewsSlot, newsSlotDue, newsFetchSlot, newsReservesVoice, type NewsItem } from './lib/newsEditorial';
type Bulletin = ReturnType<typeof buildLocalBulletin>;
type SourceHealth = {source: string; platform: string; status: string; count: number};
import {
  fetchAllArtistTracks,
  fetchTracksPage,
  getArtistProfile,
  buildCatalog,
  AudiusTrack,
  AudiusUser,
  Album,
} from './lib/audius';
import {
  getCurrentBlock,
  getNextBlock,
  generateQueue,
  getWelcomeMessage,
  getBlockChangeMessage,
  ScheduleBlock,
} from './lib/scheduler';
import { poeticCredit } from './lib/poeticCredits';
import { initTTS, speak, speakStationID, stopSpeaking, isTTSAvailable } from './lib/tts';
import { initTTSSystem, unlockTTS, speakAd, speakBulletin, stopTTS, isTTSReady, type BulletinProgress } from './lib/ttsService';
import { adScheduler } from './lib/adScheduler';
import { AD_INTERVAL_SECONDS, AD_FIRST_SPOT_SECONDS, AD_RETRY_SECONDS, nextAdDelay, accumulateMusicSeconds, AD_SPOT_DURATION_MS, AD_SPOT_WATCHDOG_MS, isCommercialHours, isAdDue } from './lib/adTiming';
import { useRadioStore } from './store/useRadioStore';
import { logSystem, logTrack, logTTS, logError, logQueue } from './lib/logger';
import { saveCatalog, loadCatalog, saveRadioState, loadRadioState } from './lib/persistence';
import Fonoteca from './components/Fonoteca';
import LocalAdvertisers from './components/LocalAdvertisers';
import {useVisitCounter} from './lib/useVisitCounter';
import VisitCounter from './components/VisitCounter';
import StationHeader from './components/StationHeader';
import NowPlaying from './components/NowPlaying';
import RadioPlayer from './components/RadioPlayer';
import ScheduleDisplay from './components/ScheduleDisplay';
import PlaylistQueue from './components/PlaylistQueue';

// ============================================================================
// TIMEOUT DE SEGURIDAD (FASE 4.3): 10 segundos
// ============================================================================


function App() {
  // Estado local
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadingMessage, setLoadingMessage] = useState('Conectando con Audius...');
  const [isReady, setIsReady] = useState(false);
  const visits=useVisitCounter();
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [lastBlockName, setLastBlockName] = useState('');
  // La publicidad depende únicamente del avance real del audio.

  // Store
  const store = useRadioStore();
  const {
    currentTrack,
    currentTTSMessage,
    queue,
    status,
    isPlaying,
    isTTSPlaying,
    catalog,
    albums,
    isCatalogLoaded,
    currentBlock,
    playedIds,
    tracksPlayedCount,
    ttsPlayedCount,
    errorCount,
    error,
  } = store;

  // Refs
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const engineRef = useRef<ContinuousAudio | null>(null);
  const newsActiveRef = useRef(false);
  const duckActiveRef = useRef(false);
  const newsPendingRef = useRef<Bulletin | null>(null);
  const newsSlotRef = useRef(-1);
  const emittedSlotRef = useRef(-1);
  const newsRetryAtRef = useRef(0);
  const newsStopRef = useRef<(() => void) | null>(null);
  const adStopRef = useRef<(() => void) | null>(null);
  const [news, setNews] = useState<Bulletin | null>(null);
  const voiceStatusText = 'Voz publicitaria original';
  const [newsStatus, setNewsStatus] = useState('En espera del primer informativo');
  const [newsSources, setNewsSources] = useState<SourceHealth[]>([]);
  const [newsPlaying, setNewsPlaying] = useState(false);
  const [newsOnAir,setNewsOnAir]=useState(false);
  const [newsProgress,setNewsProgress]=useState<BulletinProgress|null>(null);
  const ttsEnabledRef = useRef(ttsEnabled);
  const poetryAnnouncedRef = useRef(false);
  const catalogRef = useRef<AudiusTrack[]>([]);
  const albumsRef = useRef<Album[]>([]);
  const adMusicSecondsRef = useRef(0);
  const nextAdDelayRef = useRef(AD_FIRST_SPOT_SECONDS);
  const lastMusicPositionRef = useRef(0);
  const lastMusicSampleRef = useRef(performance.now());
  const startedRef = useRef(false);
  const adActiveRef = useRef(false);
  const adTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const adWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const adGenerationRef = useRef(0);

  useEffect(() => { ttsEnabledRef.current = ttsEnabled; }, [ttsEnabled]);
  useEffect(() => { catalogRef.current = catalog; }, [catalog]);
  useEffect(() => { albumsRef.current = albums; }, [albums]);

  // ========================================================================
  // SISTEMA DE PUBLICIDAD: Los anuncios ahora se manejan como parte de la cola
  // No necesitamos lógica separada, todo fluye naturalmente en handleAdvance
  // ========================================================================

  // ========================================================================
  // FASE 2: CARGA DEL CATÁLOGO
  // ========================================================================
  useEffect(() => {
    async function loadCatalogData() {
      try {
        // Intentar cargar desde caché primero
        setLoadingMessage('Verificando caché local...');
        setLoadingProgress(5);
        const cached = loadCatalog();

        if (cached && cached.tracks.length > 0 && cached.artist) {
          setLoadingMessage(`Catálogo en caché: ${cached.tracks.length} pistas`);
          setLoadingProgress(50);
          store.setCatalog(cached.tracks, cached.albums);
          catalogRef.current = cached.tracks;
          albumsRef.current = cached.albums;

          // Actualizar en background
          setLoadingMessage('Actualizando catálogo...');
          refreshCatalogInBackground(cached);
        } else {
          // Start with the first page; a large catalogue must not block listening.
          setLoadingMessage('Cargando las primeras pistas de Audius...');
          setLoadingProgress(20);
          const [artist, tracks] = await Promise.all([getArtistProfile(), fetchTracksPage()]);
          if (!tracks.length) throw Error('Audius no ha devuelto pistas disponibles');
          const fullCatalog = buildCatalog(artist, tracks);
          saveCatalog(fullCatalog);
          store.setCatalog(fullCatalog.tracks, fullCatalog.albums);
          catalogRef.current = fullCatalog.tracks;
          albumsRef.current = fullCatalog.albums;
          // Refresh independently; the current playlist is never replaced mid-song.
          void refreshCatalogInBackground(fullCatalog);
          setLoadingProgress(95);
        }

        // Inicializar TTS
        initTTS();
        initTTSSystem(); // Nuevo sistema TTS mejorado

        // Cargar estado previo
        const savedState = loadRadioState();
        if (savedState) {
          store.setVolume(savedState.volume);
          setTtsEnabled(savedState.ttsEnabled);
        }

        setLoadingProgress(100);
        setLoadingMessage('¡Emisora lista!');
        logSystem('Emisora inicializada correctamente');

        setTimeout(() => setIsReady(true), 600);
      } catch (err) {
        console.error('[App] Error loading catalog:', err);
        logError('Error al cargar catálogo', err);
        setLoadingMessage('No se pudo conectar con Audius. Reintentando…');
        setTimeout(() => void loadCatalogData(), 5000);
      }
    }

    loadCatalogData();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Refrescar catálogo en background
  async function refreshCatalogInBackground(cached: any) {
    try {
      const artist = await getArtistProfile();
      const tracks = await fetchAllArtistTracks();
      if (tracks.length > cached.tracks.length) {
        const fullCatalog = buildCatalog(artist, tracks);
        saveCatalog(fullCatalog);
        store.setCatalog(fullCatalog.tracks, fullCatalog.albums);
        catalogRef.current = fullCatalog.tracks;
        albumsRef.current = fullCatalog.albums;
        logSystem(`Catálogo actualizado: ${cached.tracks.length} → ${tracks.length} pistas`);
      }
    } catch (e) {
      logError('Error actualizando catálogo en background', e);
    }
  }

  // ========================================================================
  // ACTUALIZAR BLOQUE DE PROGRAMACIÓN CADA MINUTO
  // ========================================================================
  useEffect(() => {
    const interval = setInterval(() => {
      const block = getCurrentBlock();
      store.setCurrentBlock(block);

      // Detectar cambio de bloque
      if (block.name !== lastBlockName && lastBlockName !== '') {
        logSystem(`Cambio de bloque: → ${block.name}`);
        store.regenerateQueue();

        // Programación nueva: precargar sin cancelar la voz ni la pista activa.
        engineRef.current?.preload();
      }
      setLastBlockName(block.name);
    }, 60000);

    return () => clearInterval(interval);
  }, [lastBlockName]); // eslint-disable-line react-hooks/exhaustive-deps

  // ========================================================================
  // FASE 4: MOTOR DE REPRODUCCIÓN - SIGUIENTE ITEM
  // ========================================================================
  const handleAdvance = useCallback(() => engineRef.current?.advance(), []);
  const peekTrack = () => {
    const state = useRadioStore.getState();
    const item = state.queue.slice(state.currentIndex + 1).find(x => x.type === 'track');
    return item?.type === 'track' ? {id: item.track.id, url: getStreamUrl(item.track.id)} : null;
  };
  const takeTrack = () => {
    const state = useRadioStore.getState();
    if (state.currentTrack) state.markTrackPlayed(state.currentTrack.id);
    for (let i = 0; i < Math.max(20, state.queue.length + 3); i++) {
      const item = useRadioStore.getState().advanceToNext();
      if (!item) return null;
      if (item.type === 'track') return {id: item.track.id, url: getStreamUrl(item.track.id)};
    }
    return null;
  };
  const updateMusicVolume = () => {
    const state = useRadioStore.getState();
    engineRef.current?.setVolume(state.isMuted ? 0 : state.volume, duckActiveRef.current);
  };
  // ========================================================================
  // UNA CUÑA DE AL MENOS 15 SEGUNDOS CADA 20 SEGUNDOS DE MÚSICA REAL
  // ========================================================================
  const syncMusicClock = (audio: HTMLAudioElement) => {
    const state=useRadioStore.getState();
    const clock=readMusicClock(audio,state.duration);
    if(clock.progress!==state.progress)state.setProgress(clock.progress);
    if(clock.duration!==state.duration)state.setDuration(clock.duration);
  };
  const handleMusicTimeUpdate = (audio: HTMLAudioElement) => {
    syncMusicClock(audio);
    const state = useRadioStore.getState();
    const delta = audio.currentTime - lastMusicPositionRef.current;
    const sampledAt = performance.now();
    const elapsed = Math.max(0, (sampledAt-lastMusicSampleRef.current)/1000);
    lastMusicSampleRef.current = sampledAt;
    lastMusicPositionRef.current = audio.currentTime;
    if (!isCommercialHours()) { adMusicSecondsRef.current = 0; nextAdDelayRef.current = AD_FIRST_SPOT_SECONDS; }
    else adMusicSecondsRef.current = accumulateMusicSeconds(adMusicSecondsRef.current, nextAdDelayRef.current, delta, elapsed,
      !adActiveRef.current && !newsActiveRef.current && !audio.paused && !audio.seeking &&
      audio.readyState >= 2 && state.adsEnabled && !state.isMuted);
    if (!isTTSReady()) return;
    if (startNews()) return;
    if (ttsEnabledRef.current && newsReservesVoice(Date.now(), newsSlotRef.current, emittedSlotRef.current, AD_SPOT_WATCHDOG_MS + 5000)) return;
    const credit = state.currentTrack && poeticCredit(state.currentTrack.id);
    if (credit && !poetryAnnouncedRef.current && ttsEnabledRef.current && !state.isMuted && !audio.paused && !audio.seeking && audio.readyState >= 2 && !adActiveRef.current && !newsActiveRef.current && audio.currentTime >= 1) {
      poetryAnnouncedRef.current = true;
      const generation = ++adGenerationRef.current;
      adActiveRef.current = true;
      const finish = () => {
        if (adGenerationRef.current !== generation || !adActiveRef.current) return;
        adActiveRef.current = false; duckActiveRef.current = false; adStopRef.current = null;
        if (adWatchdogRef.current) clearTimeout(adWatchdogRef.current);
        adWatchdogRef.current = null; updateMusicVolume();
      };
      adStopRef.current = () => { finish(); stopTTS(); };
      adWatchdogRef.current = setTimeout(() => { finish(); stopTTS(); }, 12000);
      speakAd(credit, finish, finish, {volume: state.volume, onStart: () => {
        if (adActiveRef.current && adGenerationRef.current === generation) { duckActiveRef.current = true; updateMusicVolume(); }
      }});
      return;
    }
    if (!audio || !state.currentTrack || audio.seeking || audio.readyState < 2 ||
        !isAdDue(adMusicSecondsRef.current, nextAdDelayRef.current, !audio.paused, adActiveRef.current || newsActiveRef.current, state.adsEnabled && !state.isMuted && isCommercialHours())) return;

    // El siguiente disparo requiere otros veinte segundos de música real, incluso entre pistas.
    // Nunca se insertan varias cuñas simultáneas ni anuncios de cola.
    adMusicSecondsRef.current = 0;
    const advertiser = adScheduler.selectNextAd();
    if (!advertiser) { nextAdDelayRef.current = AD_RETRY_SECONDS; return; }

    const generation = ++adGenerationRef.current;
    adActiveRef.current = true;
    state.setCurrentAd(advertiser);
    state.setIsPlayingAd(true);
    logSystem(`Preparando cuña: ${advertiser.name}`);
    let voiceStarted = false;

    const finish = () => {
      if (!adActiveRef.current || adGenerationRef.current !== generation) return;
      adActiveRef.current = false;
      duckActiveRef.current = false;
      adStopRef.current = null;
      if (adTimerRef.current) clearTimeout(adTimerRef.current);
      if (adWatchdogRef.current) clearTimeout(adWatchdogRef.current);
      adTimerRef.current = null;
      adWatchdogRef.current = null;
      const latest = useRadioStore.getState();
      latest.setIsPlayingAd(false);
      latest.setCurrentAd(null);
      adMusicSecondsRef.current = 0;
      nextAdDelayRef.current = nextAdDelay(voiceStarted);
      lastMusicPositionRef.current = engineRef.current?.audio?.currentTime ?? 0;
      lastMusicSampleRef.current = performance.now();
      updateMusicVolume();
      logSystem('Cuña terminada: volumen musical restaurado sin interrupción');
    };

    adStopRef.current = () => { finish(); stopTTS(); };

    // La cuña debe durar AL MENOS 15 segundos. La canción solo se reanuda
    // cuando han transcurrido 15 segundos Y la voz ha terminado realmente.
    // Un watchdog independiente protege ante motores TTS que no emiten onend.
    let minimumReached = false;
    let voiceFinished = false;
    const finishIfReady = () => {
      if (minimumReached && voiceFinished) finish();
    };
    adTimerRef.current = setTimeout(() => {
      minimumReached = true;
      finishIfReady();
    }, AD_SPOT_DURATION_MS);
    adWatchdogRef.current = setTimeout(() => {
      if (!adActiveRef.current || adGenerationRef.current !== generation) return;
      logError('El motor de voz no completó la cuña dentro del máximo de seguridad');
      stopTTS();
      minimumReached = true;
      voiceFinished = true;
      finish();
    }, AD_SPOT_WATCHDOG_MS);

    speakAd(
      advertiser.adScript,
      () => {
        voiceFinished = true;
        duckActiveRef.current = false; updateMusicVolume();
        finishIfReady();
      },
      (error) => {
        logError('Fallo en la locución informativa: ' + error);
        voiceFinished = true;
        finish(); // Si la voz falla, no dejar la música atenuada.
      },
      {volume: state.volume, onStart: () => { if(adActiveRef.current && adGenerationRef.current === generation && !voiceStarted) { voiceStarted = true; duckActiveRef.current = true; adScheduler.recordAdStarted(advertiser); useRadioStore.getState().incrementAdPlayCount(); logSystem('Cuña audible iniciada: '+advertiser.name); updateMusicVolume(); } }}
    );
  };

  function startNews(): boolean {
    const pending = newsPendingRef.current;
    const now = Date.now();
    const slot = newsSlotRef.current;
    if (!pending || adActiveRef.current || newsActiveRef.current || !newsSlotDue(now, slot, emittedSlotRef.current) || now < newsRetryAtRef.current || !isTTSReady()) return false;
    const state = useRadioStore.getState();
    if (state.isMuted || !ttsEnabledRef.current || !state.isPlaying) return false;
    newsActiveRef.current = true;
    setNewsPlaying(true);setNewsOnAir(false);setNewsProgress(null);
    setNewsStatus('Preparando locución de la gaceta');
    let voiceStarted = false;
    const script = pending.script;
    const finish = (ok: boolean, seconds: number) => {
      if (!newsActiveRef.current) return;
      newsActiveRef.current = false; duckActiveRef.current = false; newsStopRef.current = null;
      lastMusicPositionRef.current = engineRef.current?.audio?.currentTime ?? 0;
      lastMusicSampleRef.current = performance.now();
      setNewsPlaying(false);setNewsOnAir(false); updateMusicVolume();
      if (!voiceStarted && !ok) {
        newsRetryAtRef.current = Date.now()+10000;
        setNewsStatus('La voz no ha comenzado · nuevo intento en 10 s');
      } else setNewsStatus(!ok ? 'Locución interrumpida; música restaurada' : seconds >= NEWS_MIN_SECONDS ? 'Emitido · '+Math.floor(seconds/60)+' min '+seconds%60+' s' : 'Edición breve · '+Math.floor(seconds/60)+' min '+seconds%60+' s; no se añade relleno');
    };
    const stop = speakBulletin(script, () => {
      if(newsActiveRef.current){
        if(!voiceStarted){
          voiceStarted=true;emittedSlotRef.current=slot;
          if(newsSlotRef.current===slot)newsPendingRef.current=null;
          logSystem('Gaceta iniciada: '+new Date(slot*NEWS_INTERVAL_MS).toLocaleTimeString('es-ES',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit'}));
        }
        duckActiveRef.current=true;setNewsOnAir(true);setNewsStatus('Gaceta en antena');updateMusicVolume();
      }
    }, finish, state.volume, () => {if(newsActiveRef.current){duckActiveRef.current=false;setNewsOnAir(false);setNewsStatus('Preparando el siguiente bloque de voz · la música continúa');updateMusicVolume();}}, progress => {if(newsActiveRef.current)setNewsProgress(progress);});
    if(newsActiveRef.current) newsStopRef.current = stop;
    return true;
  }
  useEffect(() => {
    let retryAfter = 0; let busy = false; let disposed = false; let controller: AbortController | null = null;
    async function tick() {
      if(disposed)return;
      startNews();
      const now = Date.now();
      const slot = newsFetchSlot(now, newsSlotRef.current, emittedSlotRef.current);
      if(slot===null || busy || now<retryAfter)return;
      busy=true;controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),25000);
      try {
        const response=await fetch('/api/news',{signal:controller.signal,cache:'no-store'});
        if(!response.ok)throw Error('HTTP '+response.status);
        const payload = await response.json() as {items:NewsItem[];sources:SourceHealth[]};
        const arrived=Date.now();
        if(disposed || arrived >= slot*NEWS_INTERVAL_MS+NEWS_RECOVERY_MS || currentNewsSlot(arrived)>slot)return;
        if(!payload.sources.some(x=>x.status==='ok'))throw Error('Fuentes temporalmente inaccesibles');
        // If a fetch spans the scheduled instant, use facts actually available at arrival.
        const bulletin=buildLocalBulletin(payload.items,Math.max(arrived,slot*NEWS_INTERVAL_MS),145);
        retryAfter=0;newsRetryAtRef.current=0;
        setNews(bulletin);setNewsSources(payload.sources);
        newsSlotRef.current=slot;
        newsPendingRef.current=bulletin;
        if(!newsActiveRef.current)setNewsStatus(bulletin.status==='empty'?'Edición breve: sin nuevas noticias locales verificables':bulletin.meetsMinimum?'Informativo preparado para emisión':'Edición breve: fuentes insuficientes para cinco minutos');
        startNews();
      } catch {
        if(!disposed){retryAfter=Date.now()+10000;if(!newsActiveRef.current)setNewsStatus('Fuentes temporalmente no disponibles · nuevo intento en 10 s');}
      }
      finally{clearTimeout(timeout);busy=false;}
    }
    void tick();
    const timer=setInterval(()=>void tick(),1000);
    const wake=()=>void tick();
    document.addEventListener('visibilitychange',wake);
    window.addEventListener('focus',wake);
    return ()=>{disposed=true;clearInterval(timer);document.removeEventListener('visibilitychange',wake);window.removeEventListener('focus',wake);controller?.abort();newsPendingRef.current=null;newsStopRef.current?.();};
  },[]);
  useEffect(() => {
    if(!ttsEnabled)newsStopRef.current?.();
    if(store.isMuted){newsStopRef.current?.();adStopRef.current?.();}
    else if(ttsEnabled)startNews();
  },[ttsEnabled,store.isMuted]);
  // The deck owns playback state, recovery, and preloading.
  useEffect(() => {
    const engine = new ContinuousAudio({
      peek: peekTrack, take: takeTrack,
      onTrack: track => {
        audioRef.current = engine.audio;
        lastMusicPositionRef.current = engine.audio?.currentTime ?? 0;
        lastMusicSampleRef.current = performance.now();
        poetryAnnouncedRef.current = false;
        const state = useRadioStore.getState();
        const item = state.queue[state.currentIndex];
        if (item?.type === 'track' && item.track.id === track.id) state.setCurrentTrack(item.track);
        state.setIsPlaying(false);
        updateMusicVolume();
      },
      onPlaying: playing => {const state=useRadioStore.getState();state.setIsPlaying(playing);if(playing){if(state.error)state.setError(null);void unlockTTS().catch(()=>{});}},
      onAutoplayBlocked: () => logSystem('Reproducción automática limitada por el navegador; emisora disponible ONLINE'),
      onError: message => { const state = useRadioStore.getState(); state.incrementErrorCount(); state.setError(message); },
      onTime: handleMusicTimeUpdate,
      onSeek: audio => { syncMusicClock(audio); lastMusicPositionRef.current = audio.currentTime; lastMusicSampleRef.current = performance.now(); },
    });
    engineRef.current = engine;
    updateMusicVolume();
    const cadence=setInterval(()=>{const audio=engine.audio;if(audio)handleMusicTimeUpdate(audio);},500);
    return () => {clearInterval(cadence);engine.dispose(); engineRef.current = null; audioRef.current = null;};
  }, []);
  useEffect(() => { updateMusicVolume(); }, [store.volume, store.isMuted]);
  // ========================================================================
  // INICIAR EMISORA (requiere interacción del usuario para autoplay)
  // ========================================================================
  const startStation = useCallback((userGesture: boolean) => {
    if (!isCatalogLoaded) return;
    if (userGesture) void unlockTTS().catch(err => logError('No pudo desbloquearse TTS', err));
    if (startedRef.current) {
      if (userGesture) engineRef.current?.resume();
      return;
    }
    startedRef.current = true;
    const block = getCurrentBlock();
    store.setCurrentBlock(block);
    setLastBlockName(block.name);
    const initialQueue = generateQueue(catalogRef.current, albumsRef.current, block);
    store.setQueue(initialQueue);
    engineRef.current?.start();
    logSystem(userGesture ? 'Usuario activó la escucha' : 'Emisora ONLINE: intento de reproducción automática');
  }, [isCatalogLoaded]);
  const handleStartStation = useCallback(() => startStation(true), [startStation]);
  useEffect(() => {
    if (isReady && isCatalogLoaded && online && !startedRef.current) startStation(false);
  }, [isReady, isCatalogLoaded, online, startStation]);

  // ========================================================================
  // PERSISTIR ESTADO
  // ========================================================================
  useEffect(() => {
    saveRadioState({
      volume: store.volume,
      ttsEnabled,
      lastTrackId: currentTrack?.id,
    });
  }, [store.volume, ttsEnabled, currentTrack]);

  // ========================================================================
  // LIMPIEZA
  // ========================================================================
  useEffect(() => {
    return () => {
      if (adTimerRef.current) clearTimeout(adTimerRef.current);
      if (adWatchdogRef.current) clearTimeout(adWatchdogRef.current);
      adActiveRef.current = false;
      stopSpeaking();
      stopTTS(); // Detener TTS de anuncios
    };
  }, []);

  // ========================================================================
  // PANTALLA DE CARGA
  // ========================================================================
  if (!isReady) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-950 to-slate-900 flex items-center justify-center">
        <div className="text-center max-w-sm px-6">
          <div className="relative w-24 h-24 mx-auto mb-8">
            <div className="absolute inset-0 rounded-full border-2 border-purple-500/20 animate-ping"></div>
            <div className="absolute inset-3 rounded-full border-2 border-purple-400/30 animate-pulse"></div>
            <div className="absolute inset-6 rounded-full border-2 border-indigo-400/20 animate-pulse" style={{ animationDelay: '500ms' }}></div>
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-14 h-14 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-purple-500/30">
                <span className="text-2xl">☁️</span>
              </div>
            </div>
          </div>
          <h2 className="text-lg font-semibold text-purple-200 mb-2">Radio El Hombre de las Nubes</h2>
          <div role="status" className={`inline-flex items-center gap-2 mb-3 rounded-full border px-3 py-1 text-xs font-bold ${online ? "border-emerald-500/40 text-emerald-300 bg-emerald-500/10" : "border-amber-500/40 text-amber-300 bg-amber-500/10"}`}><span className="w-2 h-2 rounded-full bg-current"/>{online ? "ONLINE" : "SIN CONEXIÓN"}</div>
          <div className="mb-3"><VisitCounter {...visits}/></div>
          <p className="text-sm text-purple-400/60 mb-6">{loadingMessage}</p>
          <div className="w-full h-1.5 bg-white/5 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-purple-500 to-indigo-500 rounded-full transition-all duration-500"
              style={{ width: `${loadingProgress}%` }}
            ></div>
          </div>
          <p className="text-[10px] text-white/20 mt-2 font-mono">{loadingProgress}%</p>
          <div className="mt-6 flex justify-center gap-1">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="w-1 bg-purple-400/40 rounded-full animate-pulse"
                style={{
                  height: `${8 + Math.random() * 16}px`,
                  animationDelay: `${i * 100}ms`,
                  animationDuration: `${0.5 + Math.random() * 0.5}s`,
                }}
              ></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ========================================================================
  // RENDER PRINCIPAL
  // ========================================================================
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-950 to-slate-900 text-white">
      {/* Fondo decorativo */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-20%] left-[-10%] w-[500px] h-[500px] bg-purple-500/[0.03] rounded-full blur-3xl animate-pulse"></div>
        <div className="absolute bottom-[-20%] right-[-10%] w-[500px] h-[500px] bg-indigo-500/[0.03] rounded-full blur-3xl animate-pulse" style={{ animationDelay: '2s' }}></div>
      </div>

      <div className="relative z-10 max-w-6xl mx-auto">
        <StationHeader online={online} visits={visits} />

        <div className="px-4 md:px-8 pb-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Columna izquierda */}
              <div className="lg:col-span-2 space-y-6">
                {/* Player Card */}
                <div className="bg-white/[0.03] backdrop-blur-xl rounded-3xl p-6 border border-white/10 shadow-2xl">
                  <RadioPlayer
                    audioRef={audioRef}
                    onStartStation={handleStartStation}
                    onAdvance={handleAdvance}
                    onPlayPause={() => { const engine=engineRef.current; if (useRadioStore.getState().isPlaying) {newsStopRef.current?.();adStopRef.current?.();engine?.pause();} else {void unlockTTS();engine?.resume();} }}
                  />
                {/* Now Playing / TTS */}
                <div className="mt-6 pt-4 border-t border-white/5">
                  {isTTSPlaying && currentTTSMessage ? (
                    <div className="text-center py-4">
                      <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-purple-500/10 border border-purple-500/20">
                        <span className="text-lg">🔊</span>
                        <span className="text-sm text-purple-200 italic">{currentTTSMessage || 'Locución en curso...'}</span>
                      </div>
                    </div>
                  ) : (
                    <NowPlaying track={currentTrack} />
                  )}
                </div>

                {/* Error display */}
                {error && (
                  <div className="mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-xs text-center">
                    ⚠️ {error}
                  </div>
                )}
              </div>

              {/* Programación */}
              <LocalAdvertisers />
              <ScheduleDisplay />
              <Fonoteca tracks={catalog} />
              <section className="bg-white/[0.03] rounded-2xl border border-white/10 p-5 space-y-3" aria-label="Informativo local">
                <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">Gaceta de noticias · Utrera y comarca</h2><span className={'text-xs rounded-full px-3 py-1 '+(newsOnAir?'bg-red-600':'bg-white/10')}>{newsOnAir?'EN ANTENA':newsPlaying?'PREPARANDO':'Cada 15 min'}</span></div>
                <p className="text-sm text-purple-200" aria-live="polite">{newsStatus}</p><p className="text-xs text-white/60" aria-live="polite">{voiceStatusText}</p><p className="text-xs text-white/40">Locución única de la emisora</p>
                {newsProgress && <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3"><p className="text-xs text-purple-200">Locución completada: {Math.floor(newsProgress.seconds/60)} min {newsProgress.seconds%60} s · {newsProgress.completed}/{newsProgress.total} bloques</p><div className="h-1.5 bg-white/10 rounded-full mt-2 overflow-hidden" role="progressbar" aria-label="Bloques de voz completados" aria-valuemin={0} aria-valuemax={newsProgress.total} aria-valuenow={newsProgress.completed}><div className="h-full bg-emerald-400 rounded-full transition-all" style={{width:100*newsProgress.completed/newsProgress.total+'%'}}/></div><p className="text-[11px] text-white/50 mt-1">{newsProgress.method==='audio-buffer'?'Duración medida del audio generado y reproducido':'Duración medida de los bloques de voz terminados'}</p></div>}
                {news && <p className="text-xs text-white/50">{news.sources.length} noticias de hoy · {Math.floor(news.estimatedSeconds/60)} min {news.estimatedSeconds%60} s estimados · zona horaria de Madrid</p>}
                <ul className="space-y-2">{news?.sources.map(item=><li key={item.url} className="border-t border-white/10 pt-2"><a href={item.url} target="_blank" rel="noreferrer" className="text-sm text-indigo-200 hover:underline">{item.title}</a><p className="text-xs text-white/50">{item.source} · {new Date(item.publishedAt).toLocaleTimeString('es-ES',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit'})}</p>{item.relatedSources?.map(r=><a key={r.url} href={r.url} target="_blank" rel="noreferrer" className="block text-xs text-indigo-300">Relacionado: {r.source}</a>)}</li>)}</ul>
                {news && news.sources.length>0 && <details className="rounded-xl bg-white/[0.03] border border-white/10 p-3 text-sm text-purple-100"><summary className="cursor-pointer font-semibold">Leer el informativo de Utrera</summary><p className="text-xs text-white/50 mt-2">Información factual con referencias a las fuentes.</p><div className="mt-3 space-y-3">{news.script.split(/\n+/).filter(Boolean).map((part,i)=><p key={i} className="leading-relaxed">{part}</p>)}</div></details>}
                {newsSources.length>0&&<details className="text-xs text-white/50"><summary className="cursor-pointer">Estado de las fuentes</summary>{newsSources.map(x=><p key={x.source} className="mt-1">{x.source}: {x.status==='ok'?x.count+' de hoy':x.status==='not_connected'?'sin acceso conectado':'no disponible'}</p>)}</details>}
              </section>
            </div>

            {/* Columna derecha */}
            <div className="space-y-6">
              {/* Cola */}
              <PlaylistQueue queue={queue} currentIndex={store.currentIndex} />

              {/* Configuración */}
              <div className="bg-white/[0.02] rounded-2xl border border-white/5 p-4 space-y-3">
                <h3 className="text-sm font-semibold text-white/70 flex items-center gap-2">
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/>
                  </svg>
                  Configuración
                </h3>

                <label className="flex items-center justify-between cursor-pointer group">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">🔊</span>
                    <span className="text-xs text-white/60 group-hover:text-white/80 transition-colors">Locuciones TTS</span>
                  </div>
                  <div className="relative">
                    <input
                      type="checkbox"
                      checked={ttsEnabled}
                      onChange={(e) => setTtsEnabled(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-white/10 rounded-full peer peer-checked:bg-purple-500/50 transition-colors"></div>
                    <div className="absolute top-0.5 left-0.5 w-4 h-4 bg-white/60 rounded-full peer-checked:translate-x-4 peer-checked:bg-purple-300 transition-all"></div>
                  </div>
                </label>

                <label className="flex items-center justify-between cursor-pointer group">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">📢</span>
                    <span className="text-xs text-white/60 group-hover:text-white/80 transition-colors">Publicidad local</span>
                  </div>
                  <div className="relative">
                    <input
                      type="checkbox"
                      checked={store.adsEnabled}
                      onChange={(e) => {
                        store.setAdsEnabled(e.target.checked);
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-white/10 rounded-full peer peer-checked:bg-amber-500/50 transition-colors"></div>
                    <div className="absolute top-0.5 left-0.5 w-4 h-4 bg-white/60 rounded-full peer-checked:translate-x-4 peer-checked:bg-amber-300 transition-all"></div>
                  </div>
                </label>

                <div className="pt-2 border-t border-white/5 space-y-1.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-white/30">Catálogo</span>
                    <span className="text-white/50 font-mono">{catalog.length} pistas</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-white/30">Reproducidas</span>
                    <span className="text-white/50 font-mono">{tracksPlayedCount}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-white/30">TTS emitidas</span>
                    <span className="text-white/50 font-mono">{ttsPlayedCount}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-white/30">En cola</span>
                    <span className="text-white/50 font-mono">{queue.length - store.currentIndex}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-white/30">Errores</span>
                    <span className={`font-mono ${errorCount > 0 ? 'text-red-400/70' : 'text-white/50'}`}>{errorCount}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-white/30">Bloque actual</span>
                    <span className="text-white/50">{currentBlock.icon} {currentBlock.name}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-white/30">Siguiente</span>
                    <span className="text-white/50">{getNextBlock().icon} {getNextBlock().name}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-white/30">Anuncios</span>
                    <span className="text-white/50 font-mono">{adScheduler.getAllAdvertisers().length} establecimientos · {store.adPlayCount} cuñas</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-white/30">Intervalo</span>
                    <span className="text-white/50 font-mono">cada {AD_INTERVAL_SECONDS} s de música · 08–20 h · cuña ≥15 s</span>
                  </div>
                </div>
              </div>

              {/* Enlace Audius */}
              <a
                href="https://audius.co/profmanuelgago"
                target="_blank"
                rel="noopener noreferrer"
                className="block bg-white/[0.02] rounded-2xl border border-white/5 p-4 hover:bg-white/[0.04] transition-colors group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500/20 to-indigo-500/20 flex items-center justify-center border border-white/5">
                    <span className="text-lg">🎵</span>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-white/70 group-hover:text-white/90 transition-colors">Perfil en Audius</p>
                    <p className="text-[10px] text-white/30">@profmanuelgago</p>
                  </div>
                  <svg className="w-4 h-4 text-white/20 ml-auto group-hover:text-white/40 transition-colors" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3" />
                  </svg>
                </div>
              </a>
            </div>
          </div>
        </div>

        <footer className="px-4 md:px-8 pb-6">
          <div className="border-t border-white/5 pt-4 flex flex-wrap items-center justify-between gap-2 text-[10px] text-white/20">
            <span>Radio El Hombre de las Nubes © 2025</span>
            <span>Emisora autónoma 24/7 • Powered by Audius</span>
            <span>Prof. Manuel Gago Fernández</span>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default App;
