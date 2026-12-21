"use client";

import { useCallback, useState } from "react";
import type { LatLng } from "@/core/geo";

export type GeoState = {
  position: LatLng | null;
  error: string | null;
  loading: boolean;
};

/** Определение Xiaomi/MIUI по user agent для специфичных инструкций. */
function isXiaomiDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent.toLowerCase();
  return ua.includes("xiaomi") || ua.includes("miui") || ua.includes("redmi") || ua.includes("poco");
}

/** Инструкция для Xiaomi по выдаче разрешений. */
function getXiaomiPermissionHelp(): string {
  return (
    "На Xiaomi/MIUI: Настройки → Приложения → [Браузер/Приложение] → Разрешения → " +
    "Геолокация → «Разрешить всегда» или «Точное местоположение». " +
    "Также проверьте: Настройки → Батарея → Экономия энергии → Отключите для этого приложения. " +
    "Настройки → Приложения → Автозапуск → Включите для браузера."
  );
}

/** Определение текущего местоположения с понятными ошибками на русском и поддержкой Xiaomi. */
export function useGeolocation() {
  const [state, setState] = useState<GeoState>({ position: null, error: null, loading: false });

  const locate = useCallback((): Promise<LatLng | null> => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setState({ position: null, error: "Геолокация не поддерживается этим устройством", loading: false });
      return Promise.resolve(null);
    }

    setState((s) => ({ ...s, loading: true, error: null }));

    // Первая попытка: высокая точность, длительный таймаут
    return new Promise((resolve) => {
      const attemptHighAccuracy = () => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const p = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
            setState({ position: p, error: null, loading: false });
            resolve(p);
          },
          (err) => {
            // Если ошибка точности или таймаут — пробуем с низкой точностью
            if (err.code === err.TIMEOUT || err.code === err.POSITION_UNAVAILABLE) {
              attemptLowAccuracy();
              return;
            }
            const message = buildErrorMessage(err);
            setState((s) => ({ ...s, error: message, loading: false }));
            resolve(null);
          },
          { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 },
        );
      };

      // Вторая попытка: низкая точность (сетевое определение), быстрый таймаут
      const attemptLowAccuracy = () => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const p = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
            setState({ position: p, error: null, loading: false });
            resolve(p);
          },
          (err) => {
            const message = buildErrorMessage(err);
            setState((s) => ({ ...s, error: message, loading: false }));
            resolve(null);
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 },
        );
      };

      const buildErrorMessage = (err: GeolocationPositionError): string => {
        const baseMessage =
          err.code === err.PERMISSION_DENIED
            ? "Доступ к геолокации запрещён. Разрешите доступ в настройках браузера или укажите адрес вручную."
            : err.code === err.TIMEOUT
              ? "Не удалось определить местоположение: превышено время ожидания GPS."
              : err.code === err.POSITION_UNAVAILABLE
                ? "GPS-сигнал недоступен. Попробуйте у окна или на улице."
                : "Не удалось определить местоположение";

        if (isXiaomiDevice()) {
          return `${baseMessage}\n\n${getXiaomiPermissionHelp()}`;
        }
        return baseMessage;
      };

      attemptHighAccuracy();
    });
  }, []);

  return { ...state, locate };
}
