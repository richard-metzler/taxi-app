"use client";

import { useEffect, useRef, useState } from "react";
import type { LatLng } from "@/core/geo";
import { api } from "@/shared/api";
import {
  isUsableRouteGeometry,
  shouldRequestDriverRoute,
  type DriverRouteRequest,
  type RoutePoint,
} from "@/features/map/route-geometry";

/**
 * Дорожный маршрут водителя до пассажира. Запросы идут через серверный OSRM,
 * обновляются с ограничением частоты и порогом смещения; при ошибке возвращается
 * null — карта показывает временную прямую линию.
 */
export function useApproachRoute(input: {
  orderId: string;
  enabled: boolean;
  driver: LatLng | null;
  pickup: LatLng | null;
  initialRoute?: RoutePoint[] | null;
}): RoutePoint[] | null {
  const { orderId, enabled, driver, pickup, initialRoute } = input;
  const [route, setRoute] = useState<RoutePoint[] | null>(null);
  const lastRequestRef = useRef<DriverRouteRequest | null>(null);
  const requestSeqRef = useRef(0);
  const initialRouteRef = useRef<RoutePoint[] | null>(null);

  const driverLat = driver?.latitude ?? null;
  const driverLng = driver?.longitude ?? null;
  const pickupLat = pickup?.latitude ?? null;
  const pickupLng = pickup?.longitude ?? null;

  useEffect(() => {
    initialRouteRef.current = isUsableRouteGeometry(initialRoute) ? initialRoute : null;
  }, [initialRoute]);

  // Смена заказа или выход из фазы приближения сбрасывает линию и отменяет
  // незавершённый запрос, чтобы старый ответ не попал на карту.
  useEffect(() => {
    requestSeqRef.current += 1;
    lastRequestRef.current = null;
    const initial =
      enabled && isUsableRouteGeometry(initialRouteRef.current) ? initialRouteRef.current : null;
    void Promise.resolve().then(() => setRoute(initial));
    return () => {
      requestSeqRef.current += 1;
    };
  }, [orderId, enabled]);

  useEffect(() => {
    if (!enabled || driverLat === null || driverLng === null || pickupLat === null || pickupLng === null) {
      return;
    }
    const origin = { latitude: driverLat, longitude: driverLng };
    const destination = { latitude: pickupLat, longitude: pickupLng };
    const now = Date.now();
    if (!shouldRequestDriverRoute(lastRequestRef.current, { origin, destination, now })) return;

    lastRequestRef.current = { origin, destination, requestedAt: now };
    const seq = ++requestSeqRef.current;
    void api.route
      .driving(origin, destination)
      .then((result) => {
        if (requestSeqRef.current !== seq) return;
        // source === "fallback" означает, что OSRM недоступен и сервер вернул
        // прямую: не фиксируем её как дорожный маршрут, а показываем fallback карты.
        setRoute(
          result.source === "osrm" && isUsableRouteGeometry(result.geometry)
            ? result.geometry
            : null,
        );
      })
      .catch(() => {
        if (requestSeqRef.current !== seq) return;
        setRoute(null);
      });
  }, [enabled, orderId, driverLat, driverLng, pickupLat, pickupLng]);

  return enabled ? route : null;
}
