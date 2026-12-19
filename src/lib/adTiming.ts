/** 
 * Reglas puras del intercalado. Medimos solo segundos REALES de canción,
 * nunca tiempo de pared o segundos transcurridos durante la cuña.
 */
export const AD_INTERVAL_SECONDS = 20;
export const AD_FIRST_SPOT_SECONDS = AD_INTERVAL_SECONDS;
export const AD_RETRY_SECONDS = 15;
export const nextAdDelay = (started: boolean) => started ? AD_INTERVAL_SECONDS : AD_RETRY_SECONDS;
export const AD_SPOT_DURATION_MS = 15_000; // Mínimo garantizado del bloque publicitario
export const AD_SPOT_WATCHDOG_MS = 60_000; // Solo para fallos del sintetizador

// Accept real playback progress even when background throttling delays timeupdate.
export function accumulateMusicSeconds(total: number, target: number, delta: number, elapsed: number, eligible: boolean): number {
  return eligible && Number.isFinite(delta) && delta > 0 && delta <= Math.max(8, elapsed + 2)
    ? Math.min(target, total + delta) : total;
}

export function nextAdMark(mediaSeconds: number): number {
  if (!Number.isFinite(mediaSeconds) || mediaSeconds < 0) return AD_INTERVAL_SECONDS;
  return (Math.floor(mediaSeconds / AD_INTERVAL_SECONDS) + 1) * AD_INTERVAL_SECONDS;
}

export function isAdDue(
  mediaSeconds: number,
  targetSeconds: number,
  isMusicPlaying: boolean,
  adAlreadyPlaying: boolean,
  enabled: boolean
): boolean {
  return (
    enabled &&
    isMusicPlaying &&
    !adAlreadyPlaying &&
    Number.isFinite(mediaSeconds) &&
    Number.isFinite(targetSeconds) &&
    mediaSeconds >= targetSeconds &&
    targetSeconds > 0
  );
}

// Horario comercial de Utrera, independiente de la zona horaria del oyente.
const commercialClock = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' });
export function isCommercialHours(now = new Date()): boolean {
  const hour = Number(commercialClock.format(now));
  return hour >= 8 && hour < 20;
}
