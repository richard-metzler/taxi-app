import { haversineMeters, type LatLng } from "../../core/geo.ts";

export type RoutePoint = [number, number];

/** Не запрашивать маршрут водителя чаще этого интервала. */
export const DRIVER_ROUTE_MIN_INTERVAL_MS = 5_000;
/** Не перестраивать маршрут, пока водитель не сместился хотя бы на это расстояние. */
export const DRIVER_ROUTE_MIN_DISTANCE_M = 50;

export type DriverRouteRequest = {
  origin: LatLng;
  destination: LatLng;
  requestedAt: number;
};

const METERS_PER_DEGREE_LAT = 111_320;

/** Проверяет, что геометрия маршрута содержит минимум две валидные точки [lat, lng]. */
export function isUsableRouteGeometry(value: unknown): value is RoutePoint[] {
  if (!Array.isArray(value) || value.length < 2) return false;
  return value.every(
    (point) =>
      Array.isArray(point) &&
      point.length >= 2 &&
      Number.isFinite(point[0]) &&
      Number.isFinite(point[1]) &&
      Math.abs(point[0]) <= 90 &&
      Math.abs(point[1]) <= 180,
  );
}

function sameLatLng(a: LatLng, b: LatLng): boolean {
  return Math.abs(a.latitude - b.latitude) < 1e-9 && Math.abs(a.longitude - b.longitude) < 1e-9;
}

/**
 * Нужно ли запросить новый маршрут водителя.
 * Первый запрос и смена точки назначения выполняются сразу; обновление —
 * только если прошёл интервал и водитель действительно сместился.
 */
export function shouldRequestDriverRoute(
  last: DriverRouteRequest | null,
  next: { origin: LatLng; destination: LatLng; now: number },
  options: { minIntervalMs?: number; minDistanceMeters?: number } = {},
): boolean {
  if (!last) return true;
  if (!sameLatLng(last.destination, next.destination)) return true;

  const minIntervalMs = options.minIntervalMs ?? DRIVER_ROUTE_MIN_INTERVAL_MS;
  const minDistanceMeters = options.minDistanceMeters ?? DRIVER_ROUTE_MIN_DISTANCE_M;
  if (next.now - last.requestedAt < minIntervalMs) return false;
  return haversineMeters(last.origin, next.origin) >= minDistanceMeters;
}

export type ClosestRoutePoint = {
  point: RoutePoint;
  segmentIndex: number;
  /** Позиция на сегменте от 0 до 1. */
  t: number;
  distanceMeters: number;
};

function toLocalMeters(point: RoutePoint, origin: LatLng): { x: number; y: number } {
  const cos = Math.cos((origin.latitude * Math.PI) / 180);
  return {
    x: (point[1] - origin.longitude) * METERS_PER_DEGREE_LAT * cos,
    y: (point[0] - origin.latitude) * METERS_PER_DEGREE_LAT,
  };
}

/** Ближайшая точка на ломаной маршрута к заданной точке (проекция на сегменты). */
export function closestPointOnRoute(
  route: readonly RoutePoint[],
  point: LatLng,
): ClosestRoutePoint | null {
  if (!isUsableRouteGeometry(route)) return null;

  let best: { point: RoutePoint; segmentIndex: number; t: number; distanceSq: number } | null = null;
  for (let i = 0; i < route.length - 1; i++) {
    const a = toLocalMeters(route[i], point);
    const b = toLocalMeters(route[i + 1], point);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    const rawT = lengthSq > 0 ? -(a.x * dx + a.y * dy) / lengthSq : 0;
    const t = Math.max(0, Math.min(1, rawT));
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const distanceSq = px * px + py * py;
    if (!best || distanceSq < best.distanceSq) {
      best = {
        segmentIndex: i,
        t,
        distanceSq,
        point: [
          route[i][0] + (route[i + 1][0] - route[i][0]) * t,
          route[i][1] + (route[i + 1][1] - route[i][1]) * t,
        ],
      };
    }
  }

  if (!best) return null;
  return {
    point: best.point,
    segmentIndex: best.segmentIndex,
    t: best.t,
    distanceMeters: Math.sqrt(best.distanceSq),
  };
}

/**
 * Обрезает маршрут по текущей позиции: пройденная часть исчезает,
 * остаётся путь от точки до конца маршрута. Если остаток короче линии — [].
 */
export function sliceRouteFromPoint(route: readonly RoutePoint[], point: LatLng): RoutePoint[] {
  if (!isUsableRouteGeometry(route)) return [];
  const closest = closestPointOnRoute(route, point);
  if (!closest) return [];

  const result: RoutePoint[] = [[point.latitude, point.longitude]];
  const pushUnique = (candidate: RoutePoint) => {
    const last = result[result.length - 1];
    if (
      haversineMeters(
        { latitude: last[0], longitude: last[1] },
        { latitude: candidate[0], longitude: candidate[1] },
      ) > 0.1
    ) {
      result.push(candidate);
    }
  };

  pushUnique(closest.point);
  for (let i = closest.segmentIndex + 1; i < route.length; i++) {
    pushUnique(route[i]);
  }
  return result;
}

/**
 * Геометрия пунктирного маршрута водителя до пассажира.
 * При наличии дорожного маршрута — только оставшаяся часть, иначе прямая как fallback.
 */
export function buildDriverRoutePoints(
  driver: LatLng,
  pickup: LatLng,
  route: readonly RoutePoint[] | null | undefined,
): RoutePoint[] {
  if (isUsableRouteGeometry(route)) {
    const remaining = sliceRouteFromPoint(route, driver);
    return remaining.length > 1 ? remaining : [];
  }
  return [
    [driver.latitude, driver.longitude],
    [pickup.latitude, pickup.longitude],
  ];
}
