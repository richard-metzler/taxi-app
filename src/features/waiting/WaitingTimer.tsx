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
        <circle cx="50" cy="50" r={radius} fill="none" stroke="rgba(196,223,230,0.18)" strokeWidth="3.5" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="#66a5ad"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={`${circumference * progress} ${circumference}`}
          style={{ filter: "drop-shadow(0 0 6px rgba(102,165,173,0.75))" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`${valueClass} font-black leading-none tabular-nums text-[#c4dfe6]`}>
          {formatWaitingTime(remainingMs)}
        </span>
        <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#c4dfe6]/90">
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
      className="inline-flex items-center gap-2 rounded-full border border-[#66a5ad]/55 bg-[#07575b]/80 px-3 py-1.5 text-sm font-bold tabular-nums text-[#c4dfe6] backdrop-blur-xl"
      role="timer"
      aria-label={`Бесплатное ожидание: ${formatWaitingTime(remainingMs)}`}
      data-testid="waiting-countdown"
    >
      <span className="h-2 w-2 rounded-full bg-[#66a5ad]" aria-hidden="true" />
      Бесплатное ожидание
      <span className="text-[#c4dfe6]">{formatWaitingTime(remainingMs)}</span>
    </span>
  );
}
