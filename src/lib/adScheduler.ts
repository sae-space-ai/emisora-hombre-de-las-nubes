/**
 * FASE 3: Programador de Anuncios (Ad Scheduler)
 * Decide CUÁNDO y QUÉ anuncio se reproduce
 */

import advertisersData from '../data/advertisers.json';
import { AD_INTERVAL_SECONDS } from './adTiming';

// Configuración hardcoded (antes venía de adConfig.json)
const AD_CONFIG = {
  adIntervalSeconds: AD_INTERVAL_SECONDS,
  adMinDurationSeconds: 15,
  adMaxDurationSeconds: 60,
  enableDucking: true,
  duckingLevel: 0.2,
  duckingFadeSeconds: 0.5,
  playAdAtStart: false,
  playAdAtEnd: false,
  enableAds: true,
  maxAdsPerTrack: Number.MAX_SAFE_INTEGER
};

export interface Advertiser {
  id: string;
  name: string;
  category: string;
  address: string;
  phone: string;
  website: string;
  since?: string;
  description: string;
  adScript: string;
  audioFile: string | null;
  ttsVoice: string;
  duration: number;
  enabled: boolean;
  sponsored?: boolean;
  slogan?: string; // Propuesta creativa original, no eslogan oficial de la empresa
  sourceUrl?: string;
  locationStatus?: 'direccion_documentada' | 'calle_documentada' | 'revision_pendiente';
  locationCheckedAt?: string;
  locationSource?: string;
  locationEvidence?: string;
}

// ORVÉLIDA SMART ROTATION 2.0: estado local, sin identificadores personales.
const ROTATION_KEY = 'orvelida.utrera.rotation.v2';
const NEW_SPOTS = new Set([
  'hermanos_ayala_sousa', 'caja_rural_de_utrera', 'manzanilla_olive',
  'cafes_mocaibo', 'olivareros_de_utrera', 'el_canton_cervecero_andaluz',
  'cervezas_vandalia', 'la_flor_de_utrera', 'ifemetal', 'rucapri'
]);
type RotationState = { seen: string[]; lastId: string | null; lastSector: string | null; completedFirstCycle: boolean };
const emptyRotation = (): RotationState => ({ seen: [], lastId: null, lastSector: null, completedFirstCycle: false });
export function sectorOf(category: string): string {
  const c = category.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/restauracion|hosteleria|cafeteria|gastronomia|alojamiento/.test(c)) return 'hosteleria';
  if (/alimentacion|panaderia|confiteria|pasteleria|carniceria|supermercado|reposteria|dulces/.test(c)) return 'alimentacion';
  if (/estetica|peluqueria|belleza/.test(c)) return 'belleza';
  if (/moda|merceria|joyeria/.test(c)) return 'moda';
  if (/papeleria|libreria|copisteria|imprenta/.test(c)) return 'papeleria';
  if (/automocion|autoescuela|bicicletas/.test(c)) return 'movilidad';
  if (/pinturas|carpinteria|ferreteria|ceramica|electrodomesticos|textil para el hogar/.test(c)) return 'hogar';
  if (/fotografia|audiovisual/.test(c)) return 'audiovisual';
  if (/floristeria|vivero/.test(c)) return 'jardineria';
  return c;
}
export class AdScheduler {
  private advertisers: Advertiser[] = [];
  private history: string[] = []; // Historial de IDs reproducidos
  private rotationState: RotationState = emptyRotation();
  private currentPlayTime = 0; // Tiempo de reproducción musical acumulado
  private nextAdTime = 0; // Tiempo en el que se debe reproducir el siguiente anuncio
  private adPlayCount = 0; // Contador de anuncios reproducidos en la pista actual
  private adInterval = AD_CONFIG.adIntervalSeconds;

  constructor() {
    this.loadAdvertisers();
  }

  /**
   * Carga los anunciantes desde el JSON
   */
  private loadAdvertisers(): void {
    this.advertisers = (advertisersData as Advertiser[]).filter(ad => ad.enabled);
    console.log(`[AdScheduler] ${this.advertisers.length} anunciantes cargados`);
  }

  /**
   * Obtiene el siguiente anuncio usando rotación inteligente
   * Evita repetir el mismo anuncio dos veces seguidas
   */
  private loadRotation(): RotationState {
    try {
      if (typeof localStorage === 'undefined') return this.rotationState;
      const raw = localStorage.getItem(ROTATION_KEY);
      if (!raw) return this.rotationState;
      const data = JSON.parse(raw);
      if (Array.isArray(data.seen) && data.seen.every((id: unknown) => typeof id === 'string') &&
          typeof data.completedFirstCycle === 'boolean' &&
          (data.lastId === null || typeof data.lastId === 'string') &&
          (data.lastSector === null || typeof data.lastSector === 'string')) {
        return { seen: [...new Set<string>(data.seen)], lastId: data.lastId,
          lastSector: data.lastSector, completedFirstCycle: data.completedFirstCycle };
      }
    } catch { /* Modo privado, almacenamiento no disponible o corrupto. */ }
    return this.rotationState;
  }

  private persistRotation(state: RotationState): void {
    this.rotationState = state;
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(ROTATION_KEY, JSON.stringify(state));
    } catch { /* La sesión mantiene su rotación en memoria. */ }
  }

  private currentCycle(enabled: Advertiser[]): RotationState {
    const state = this.loadRotation();
    const ids = new Set(enabled.map(ad => ad.id));
    state.seen = state.seen.filter(id => ids.has(id));
    if (enabled.length && enabled.every(ad => state.seen.includes(ad.id))) {
      state.seen = [];
      state.completedFirstCycle = true;
    }
    return state;
  }

  // La prioridad de las diez incorporaciones termina al cerrar la primera vuelta.
  // Diversidad sectorial antes que prioridad: nunca se repite sector si hay alternativa.
  selectNextAd(): Advertiser | null {
    const enabled = this.advertisers.filter(ad => ad.enabled);
    if (!enabled.length) return null;
    const state = this.currentCycle(enabled);
    let pool = enabled.filter(ad => !state.seen.includes(ad.id));
    if (pool.some(ad => ad.id !== state.lastId)) pool = pool.filter(ad => ad.id !== state.lastId);
    if (pool.some(ad => sectorOf(ad.category) !== state.lastSector)) {
      pool = pool.filter(ad => sectorOf(ad.category) !== state.lastSector);
    }
    if (!state.completedFirstCycle && pool.some(ad => NEW_SPOTS.has(ad.id))) {
      pool = pool.filter(ad => NEW_SPOTS.has(ad.id));
    }
    // Elegir el sector con más cuñas pendientes evita acumular sectores grandes al final.
    const counts = new Map<string, number>();
    for (const ad of enabled.filter(ad => !state.seen.includes(ad.id))) {
      const sector = sectorOf(ad.category);
      counts.set(sector, (counts.get(sector) ?? 0) + 1);
    }
    const max = Math.max(...pool.map(ad => counts.get(sectorOf(ad.category)) ?? 0));
    pool = pool.filter(ad => counts.get(sectorOf(ad.category)) === max);
    return pool[Math.floor(Math.random() * pool.length)] ?? null;
  }

  // Solo contabilizamos la cuña cuando comienza realmente su locución.
  recordAdStarted(ad: Advertiser): void {
    const enabled = this.advertisers.filter(item => item.enabled);
    if (!enabled.some(item => item.id === ad.id)) return;
    const state = this.currentCycle(enabled);
    if (!state.seen.includes(ad.id)) state.seen.push(ad.id);
    state.lastId = ad.id;
    state.lastSector = sectorOf(ad.category);
    this.persistRotation(state);
    this.history.push(ad.id);
    if (this.history.length > 5) this.history.shift();
  }

  getNextAd(): Advertiser | null {
    const selected = this.selectNextAd();
    if (selected) this.recordAdStarted(selected);
    return selected;
  }

  /**
   * Verifica si es momento de reproducir un anuncio durante la pista
   * @param currentTime - Tiempo actual de reproducción en segundos
   * @param nextAdTime - Tiempo programado para el próximo anuncio
   */
  shouldPlayAdDuringTrack(currentTime: number, nextAdTime: number): boolean {
    if (!AD_CONFIG.enableAds) return false;
    if (this.adPlayCount >= AD_CONFIG.maxAdsPerTrack) return false;

    // CRÍTICO: Usar comparación >= en lugar de módulo
    if (currentTime >= nextAdTime && nextAdTime > 0) {
      console.log(`[AdScheduler] ✅ Momento de anuncio en ${currentTime}s (next: ${nextAdTime}s)`);
      return true;
    }

    return false;
  }

  /**
   * Resetea el temporizador para el siguiente anuncio
   */
  resetAdTimer(currentTime: number): void {
    this.nextAdTime = currentTime + this.adInterval;
    this.adPlayCount++;
    console.log(`[AdScheduler] Próximo anuncio en ${this.nextAdTime}s (count: ${this.adPlayCount})`);
  }

  /**
   * Verifica si se debe reproducir un anuncio al inicio de la pista
   */
  shouldPlayAdAtStart(): boolean {
    return AD_CONFIG.enableAds && AD_CONFIG.playAdAtStart;
  }

  /**
   * Verifica si se debe reproducir un anuncio al final de la pista
   */
  shouldPlayAdAtEnd(): boolean {
    return AD_CONFIG.enableAds && AD_CONFIG.playAdAtEnd;
  }

  /**
   * Resetea el estado para una nueva pista
   */
  resetForNewTrack(): void {
    this.currentPlayTime = 0;
    this.nextAdTime = this.adInterval; // Primer anuncio durante la pista
    this.adPlayCount = 0;
    console.log('[AdScheduler] Reset para nueva pista');
  }

  /**
   * Actualiza el tiempo de reproducción actual
   */
  updatePlayTime(currentTime: number): void {
    this.currentPlayTime = currentTime;
  }

  /**
   * Obtiene todos los anunciantes
   */
  getAllAdvertisers(): Advertiser[] {
    return this.advertisers;
  }

  /** Catálogo documental completo, incluidas las reseñas pausadas. */
  getCatalog(): Advertiser[] {
    return advertisersData as Advertiser[];
  }

  /**
   * Obtiene estadísticas
   */
  getStats(): {
    totalAdvertisers: number;
    adsPlayedInTrack: number;
    historyLength: number;
  } {
    return {
      totalAdvertisers: this.advertisers.length,
      adsPlayedInTrack: this.adPlayCount,
      historyLength: this.history.length,
    };
  }

  /**
   * Configura el intervalo de anuncios
   */
  setAdInterval(seconds: number): void {
    this.adInterval = seconds;
    console.log(`[AdScheduler] Intervalo configurado: ${seconds}s`);
  }

  /**
   * Habilita/deshabilita un anunciante
   */
  toggleAdvertiser(id: string, enabled: boolean): void {
    const advertiser = this.advertisers.find(ad => ad.id === id);
    if (advertiser) {
      advertiser.enabled = enabled;
      // Mantener el progreso de la vuelta al cambiar el catálogo.
      console.log(`[AdScheduler] Anunciante ${id} ${enabled ? 'habilitado' : 'deshabilitado'}`);
    }
  }
}

// Exportar instancia singleton
export const adScheduler = new AdScheduler();
