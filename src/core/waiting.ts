/**
 * Общие правила этапа ожидания водителя у точки подачи.
 * Используются и сервером, и клиентами, чтобы таймер и ограничение прибытия
 * считались по одним и тем же константам.
 */

/** Бесплатное ожидание пассажира после прибытия водителя — 3 минуты. */
export const FREE_WAIT_SECONDS = 180;
export const FREE_WAIT_MS = FREE_WAIT_SECONDS * 1000;

/** Водитель может нажать «Прибыл», только если он не дальше 200 м от точки подачи. */
export const DRIVER_ARRIVAL_MAX_DISTANCE_METERS = 200;

/**
 * Остаток бесплатного ожидания по серверным меткам прибытия и текущего времени.
 * Клиент не использует локальные часы для определения начала ожидания.
 */
export function waitingRemainingMs(
  arrivedAt: string | null | undefined,
  serverNow: string | null | undefined,
): number {
  if (!arrivedAt || !serverNow) return 0;
  const arrived = Date.parse(arrivedAt);
  const now = Date.parse(serverNow);
  if (!Number.isFinite(arrived) || !Number.isFinite(now)) return 0;
  return Math.max(0, Math.min(FREE_WAIT_MS, arrived + FREE_WAIT_MS - now));
}

/** Формат таймера ожидания: «03:00». */
export function formatWaitingTime(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/** Доля оставшегося времени для кольцевого индикатора (1 — полный круг). */
export function waitingProgress(remainingMs: number): number {
  if (!Number.isFinite(remainingMs)) return 0;
  return Math.max(0, Math.min(1, remainingMs / FREE_WAIT_MS));
}

/** Доступно ли водителю действие «Прибыл» по расстоянию до точки подачи. */
export function isWithinArrivalRadius(distanceMeters: number | null | undefined): boolean {
  return (
    typeof distanceMeters === "number" &&
    Number.isFinite(distanceMeters) &&
    distanceMeters <= DRIVER_ARRIVAL_MAX_DISTANCE_METERS
  );
}
