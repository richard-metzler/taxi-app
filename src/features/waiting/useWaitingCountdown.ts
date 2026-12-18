"use client";

import { useEffect, useState } from "react";
import { waitingRemainingMs } from "@/core/waiting";

/**
 * Обратный отсчёт бесплатного ожидания.
 * Стартовое значение всегда вычисляется из серверных меток arrivedAt и serverNow,
 * а локальные часы используются только для тиков между опросами. При каждом новом
 * ответе сервера (включая возврат из фона и восстановление связи) отсчёт
 * пересчитывается заново от серверного времени прибытия.
 */
export function useWaitingCountdown(
  arrivedAt: string | null | undefined,
  serverNow: string | null | undefined,
  active: boolean,
): number {
  const [remainingMs, setRemainingMs] = useState(() =>
    active && arrivedAt && serverNow ? waitingRemainingMs(arrivedAt, serverNow) : 0,
  );

  useEffect(() => {
    if (!active || !arrivedAt || !serverNow) {
      // Сброс и первый тик — в микрозадаче, а не синхронно в теле эффекта.
      void Promise.resolve().then(() => setRemainingMs(0));
      return;
    }
    const deadline = Date.now() + waitingRemainingMs(arrivedAt, serverNow);
    const update = () => setRemainingMs(Math.max(0, deadline - Date.now()));
    const timer = setInterval(update, 250);
    void Promise.resolve().then(update);
    return () => clearInterval(timer);
  }, [active, arrivedAt, serverNow]);

  return active ? remainingMs : 0;
}
