"use client";

import { formatWaitingTime, waitingProgress } from "@/core/waiting";
import { useWaitingCountdown } from "./useWaitingCountdown";

type TimerProps = {
  arrivedAt: string | null | undefined;
  serverNow: string | null | undefined;
  active?: boolean;
  size?: "sm" | "md";
};

/** Кольцевой таймер бесплатного ожидания, синхронизированный с сервером. */
export function WaitingTimer({ arrivedAt, serverNow, active = true, size = "md" }: TimerProps) {
  const remainingMs = useWaitingCountdown(arrivedAt, serverNow, active);
  const progress = waitingProgress(remainingMs);
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const expired = remainingMs <= 0;
  const boxClass = size === "sm" ? "h-20 w-20" : "h-24 w-24";
  const valueClass = size === "sm" ? "text-lg" : "text-2xl";

  return (
    <div
      className={`relative ${boxClass} shrink-0`}
      role="timer"
      aria-live="off"
      aria-label={`Бесплатное ожидание: ${formatWaitingTime(remainingMs)}`}
      data-testid="waiting-timer"
    >
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="rgba(33,32,31,0.10)" strokeWidth="3.5" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="#F2C200"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={`${circumference * progress} ${circumference}`}
          
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`${valueClass} font-black leading-none tabular-nums text-[#21201F]`}>
          {formatWaitingTime(remainingMs)}
        </span>
        <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#6B6B6B]">
          {expired ? "вышло" : "ожидание"}
        </span>
      </div>
    </div>
  );
}

/** Компактная плашка таймера для верхней части экрана. */
export function WaitingCountdownPill({ arrivedAt, serverNow, active = true }: Omit<TimerProps, "size">) {
  const remainingMs = useWaitingCountdown(arrivedAt, serverNow, active);
  return (
    <span
      className="inline-flex items-center gap-2 rounded-full border border-black/[0.06] bg-white px-3 py-1.5 text-sm font-bold tabular-nums text-ink shadow-[0_3px_12px_rgba(20,21,23,0.10)]"
      role="timer"
      aria-label={`Бесплатное ожидание: ${formatWaitingTime(remainingMs)}`}
      data-testid="waiting-countdown"
    >
      <span className="h-2 w-2 rounded-full bg-[#FFDB4D]" aria-hidden="true" />
      Бесплатное ожидание
      <span className="text-[#21201F]">{formatWaitingTime(remainingMs)}</span>
    </span>
  );
}
