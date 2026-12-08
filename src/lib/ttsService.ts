/**
 * Servicio TTS Mejorado para Anuncios Publicitarios
 * Maneja correctamente la carga de voces y el desbloqueo del navegador
 */

// ============================================================================
// ESTADO GLOBAL
// ============================================================================

let voicesLoaded = false;
let spanishVoice: SpeechSynthesisVoice | null = null;
let ttsUnlocked = false;

// ============================================================================
// INICIALIZACIÓN
// ============================================================================

/**
 * Inicializa el sistema TTS y precarga las voces
 */
export function initTTSSystem(): void {
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    console.warn('[TTS] Speech Synthesis no disponible en este navegador');
    return;
  }

  console.log('[TTS] 🔄 Inicializando sistema TTS...');

  // Cargar voces
  loadVoices();

  // Escuchar el evento voiceschanged (se dispara cuando las voces están listas)
  window.speechSynthesis.onvoiceschanged = () => {
    console.log('[TTS] ✅ Voces cargadas');
    loadVoices();
  };
}

/**
 * Carga las voces disponibles y busca una voz en español
 */
function loadVoices(): void {
  if (!window.speechSynthesis) return;

  const voices = window.speechSynthesis.getVoices();
  
  if (voices.length === 0) {
    console.log('[TTS] ⏳ Voces aún no disponibles...');
    return;
  }

  console.log(`[TTS] 📋 ${voices.length} voces disponibles`);

  // Buscar voz en español (priorizar España)
  spanishVoice = 
    voices.find(v => v.lang.startsWith('es') && /sevill|andaluz|andaluc/i.test(v.name) && /female|mujer|femenin/i.test(v.name)) ||
    voices.find(v => v.lang === 'es-ES' && /elvira|helena|laura|monica|mónica|female|mujer|femenin/i.test(v.name)) ||
    voices.find(v => v.lang === 'es-ES') ||
    voices.find(v => v.lang.startsWith('es-')) ||
    voices.find(v => v.lang === 'es') ||
    null;

  if (spanishVoice) {
    console.log(`[TTS] ✅ Voz española seleccionada: ${spanishVoice.name} (${spanishVoice.lang})`);
  } else {
    console.warn('[TTS] ⚠️ No se encontró voz en español, usando voz por defecto');
  }

  voicesLoaded = true;
}

/**
 * Desbloquea el TTS con una interacción del usuario
 * Debe llamarse en respuesta a un clic del usuario
 */
export async function unlockTTS(): Promise<boolean> {
  if (ttsUnlocked) {
    console.log('[TTS] ✅ TTS ya desbloqueado');
    return true;
  }

  if (!window.speechSynthesis) {
    console.error('[TTS] ❌ Speech Synthesis no disponible');
    return false;
  }

  console.log('[TTS] 🔓 Desbloqueando TTS...');

  return new Promise((resolve) => {
    // Cancelar cualquier TTS previo
    window.speechSynthesis.cancel();

    // Crear utterance silencioso para desbloquear
    const utterance = new SpeechSynthesisUtterance('');
    utterance.volume = 0;
    utterance.lang = 'es-ES';

    utterance.onend = () => {
      console.log('[TTS] ✅ TTS desbloqueado correctamente');
      ttsUnlocked = true;
      resolve(true);
    };

    utterance.onerror = (event) => {
      console.error('[TTS] ❌ Error desbloqueando TTS:', event.error);
      // Aún así marcar como desbloqueado para intentar continuar
      ttsUnlocked = true;
      resolve(false);
    };

    try { window.speechSynthesis.speak(utterance); }
    catch { ttsUnlocked = true; resolve(false); }

    // Timeout de seguridad
    setTimeout(() => {
      if (!ttsUnlocked) {
        console.warn('[TTS] ⚠️ Timeout desbloqueando TTS, continuando de todos modos');
        ttsUnlocked = true;
        resolve(false);
      }
    }, 1000);
  });
}

// ============================================================================
// REPRODUCCIÓN DE ANUNCIOS
// ============================================================================

/**
 * Reproduce un anuncio publicitario con TTS
 * @param script - Texto a reproducir
 * @param onEnd - Callback cuando termina
 * @param onError - Callback si hay error
 */
export function speakAd(
  script: string,
  onEnd?: () => void,
  onError?: (error: string) => void,
  options: { onStart?: () => void; volume?: number } = {}
): void {
  if (!window.speechSynthesis) {
    console.error('[TTS] ❌ Speech Synthesis no disponible');
    onError?.('Speech Synthesis no disponible');
    return;
  }

  // No entrar en espera infinita: algunos navegadores no notifican voiceschanged.
  if (!voicesLoaded) loadVoices();

  console.log(`[TTS] 🎙️ Reproduciendo anuncio: "${script.substring(0, 50)}..."`);

  // Cancelar cualquier TTS previo
  window.speechSynthesis.cancel();

  // Crear utterance
  const utterance = new SpeechSynthesisUtterance(script);
  utterance.lang = 'es-ES';
  utterance.rate = 0.94;
  utterance.pitch = 1.02;
  utterance.volume = Math.max(0, Math.min(1, options.volume ?? 1));

  // Usar voz española si está disponible
  if (spanishVoice) {
    utterance.voice = spanishVoice;
  }

  // Callbacks
  utterance.onstart = () => {
    console.log('[TTS] ▶️ TTS iniciado');
    options.onStart?.();
  };

  utterance.onend = () => {
    console.log('[TTS] ✅ TTS terminado');
    onEnd?.();
  };

  utterance.onerror = (event) => {
    console.error('[TTS] ❌ Error en TTS:', event.error);
    onError?.(event.error);
  };

  // La voz debe comenzar inmediatamente, sin temporizadores encadenados.
  try {
    window.speechSynthesis.speak(utterance);
  } catch (error) {
    console.error('[TTS] Error llamando a speak():', error);
    onError?.('No pudo iniciar la voz de la cuña');
  }
}

/**
 * Verifica si el TTS está disponible y desbloqueado
 */
export function isTTSReady(): boolean {
  return typeof window !== 'undefined' && 
         !!window.speechSynthesis && 
         voicesLoaded;
}

/**
 * Obtiene información de debug del TTS
 */
export function getTTSDebugInfo(): {
  available: boolean;
  voicesLoaded: boolean;
  ttsUnlocked: boolean;
  spanishVoice: string | null;
  totalVoices: number;
} {
  const voices = window.speechSynthesis?.getVoices() || [];
  
  return {
    available: typeof window !== 'undefined' && !!window.speechSynthesis,
    voicesLoaded,
    ttsUnlocked,
    spanishVoice: spanishVoice?.name || null,
    totalVoices: voices.length,
  };
}

/**
 * Detiene cualquier TTS en curso
 */
export function stopTTS(): void {
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
    console.log('[TTS] ⏹️ TTS detenido');
  }
}

/** Chunked speech avoids long-utterance truncation in browser speech engines. */
export function speakBulletin(script: string, onStart: () => void, onFinish: (ok: boolean, seconds: number) => void, volume = 1): () => void {
  const chunks: string[] = [];
  for (const paragraph of script.split(/\n+/)) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    while (words.length) {
      let count = Math.min(45, words.length);
      if (count < words.length) for (let i=count-1;i>=24;i--) if (/[.!?;:]$/.test(words[i])) { count=i+1; break; }
      chunks.push(words.splice(0,count).join(' '));
    }
  }
  let done = false; let start = 0; let position = 0; let timer: ReturnType<typeof setTimeout> | null = null;
  const finish = (ok: boolean) => {if(done)return; done=true; if(timer)clearTimeout(timer); if(!ok)stopTTS(); onFinish(ok, start ? Math.round((Date.now()-start)/1000) : 0);};
  const next = () => {
    if(done)return; if(timer)clearTimeout(timer); if(position>=chunks.length){finish(true);return;}
    const chunk=chunks[position++]; let settled=false;
    const settle = (ok:boolean) => {if(done||settled)return;settled=true;if(timer)clearTimeout(timer);if(ok)next();else finish(false);};
    timer=setTimeout(()=>settle(false), 35000);
    speakAd(chunk,()=>settle(true),()=>settle(false),{volume,onStart:()=>{if(!done&&!start){start=Date.now();onStart();}}});
  };
  next(); return () => finish(false);
}
