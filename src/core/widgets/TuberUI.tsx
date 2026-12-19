"use client";

import Image from "next/image";
import type { ReactNode } from "react";

/** Единые визуальные примитивы в духе Яндекс Такси: шапка, карточка, круглая кнопка. */

export function TuberHeader({
  onBack,
  onProfile,
  brand = "рядом",
  leading,
  actions,
  iconBack = false,
}: {
  onBack?: () => void;
  onProfile?: () => void;
  brand?: string;
  /** Дополнительные элементы сразу после кнопки «Назад». */
  leading?: ReactNode;
  /** Дополнительные действия перед кнопкой профиля. */
  actions?: ReactNode;
  /** Компактная круглая кнопка «Назад» вместо подписи. */
  iconBack?: boolean;
}) {
  return (
    <header className="relative z-30 flex items-center justify-between gap-2 px-4 pt-[calc(env(safe-area-inset-top)+14px)] pb-2 text-ink">
      <div className="relative z-30 flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          disabled={!onBack}
          aria-label={iconBack ? "Назад" : undefined}
          className={
            iconBack
              ? "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-2xl text-ink shadow-[0_3px_12px_rgba(20,21,23,0.12)] transition active:scale-95 disabled:invisible"
              : "flex h-11 shrink-0 items-center gap-0.5 rounded-full bg-white px-3.5 text-[15px] font-semibold text-ink shadow-[0_3px_12px_rgba(20,21,23,0.12)] transition active:scale-95 disabled:invisible"
          }
        >
          {iconBack ? (
            <span className="text-2xl leading-none">‹</span>
          ) : (
            <>
              <span className="text-2xl leading-none">‹</span> Назад
            </>
          )}
        </button>
        {leading}
      </div>
      <span
        className={`pointer-events-none absolute left-1/2 top-[calc(env(safe-area-inset-top)+14px)] flex h-11 -translate-x-1/2 items-center rounded-full bg-white/90 px-3.5 text-[20px] font-black tracking-tight text-ink shadow-[0_3px_12px_rgba(20,21,23,0.10)] ${
          leading ? "max-[359px]:hidden" : ""
        }`}
      >
        {brand}
      </span>
      <div className="relative z-30 flex shrink-0 items-center gap-2">
        {actions}
        {onProfile ? (
          <button
            type="button"
            aria-label="Профиль"
            onClick={onProfile}
            className="relative z-30 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-ink shadow-[0_3px_12px_rgba(20,21,23,0.12)] transition active:scale-95"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="7.5" r="3.2" />
              <path d="M5.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5" strokeLinecap="round" />
            </svg>
          </button>
        ) : null}
      </div>
    </header>
  );
}

export function GlassCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={`rounded-[24px] border border-black/[0.06] bg-white shadow-[0_8px_28px_rgba(20,21,23,0.12)] ${className}`}
    >
      {children}
    </section>
  );
}

export function RoundAction({ glyph, label, onClick }: { glyph: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-[84px] flex-col items-center gap-1.5 text-ink">
      <span className="flex h-14 w-14 items-center justify-center rounded-full border border-black/[0.06] bg-white text-xl text-ink shadow-[0_4px_14px_rgba(20,21,23,0.14)] transition active:scale-95">
        {glyph}
      </span>
      <span className="rounded-full bg-white/90 px-2 py-0.5 text-center text-[12px] font-semibold leading-tight text-ink shadow-sm">
        {label}
      </span>
    </button>
  );
}

export function TaxiArt({ view, className = "" }: { view: "front" | "top"; className?: string }) {
  return (
    <div className={`pointer-events-none relative ${className}`}>
      <Image
        src={view === "front" ? "/images/taxi-3d-front.jpg" : "/images/taxi-3d-top.jpg"}
        alt=""
        fill
        unoptimized
        className="object-contain drop-shadow-[0_12px_22px_rgba(20,21,23,0.18)]"
        aria-hidden="true"
      />
    </div>
  );
}

/** Светлый фон приложения с мягким тёплым акцентом в духе Яндекс Такси. */
export function TuberBackdrop({ blue = false }: { blue?: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <div
        className={
          blue
            ? "absolute inset-0 bg-[linear-gradient(180deg,#FFFFFF_0%,#F2F3F5_55%,#FFFFFF_100%)]"
            : "absolute inset-0 bg-[#F2F3F5]"
        }
      />
      {!blue ? (
        <div className="absolute inset-x-0 bottom-0 h-[46%] bg-[radial-gradient(ellipse_at_50%_100%,rgba(255,219,77,0.28)_0%,rgba(255,219,77,0.08)_42%,rgba(242,243,245,0)_76%)]" />
      ) : null}
    </div>
  );
}
