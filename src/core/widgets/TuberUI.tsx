"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { Icon } from "./icons";

/** Единые визуальные примитивы в духе современного сервиса такси: шапка, карточка, круглая кнопка. */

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
    <header className="relative z-30 flex items-center justify-between gap-2 px-4 pt-[calc(env(safe-area-inset-top)+4px)] pb-1.5 text-ink">
      <div className="relative z-30 flex min-w-0 items-center gap-2">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label="Назад"
            className={
              iconBack
                ? "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-black/[0.05] bg-white text-ink shadow-[0_4px_16px_rgba(20,21,23,0.12)] transition duration-150 active:scale-95"
                : "flex h-11 shrink-0 items-center gap-1 rounded-full border border-black/[0.05] bg-white px-3.5 text-[15px] font-semibold text-ink shadow-[0_4px_16px_rgba(20,21,23,0.12)] transition duration-150 active:scale-95"
            }
          >
            <Icon name="arrow-left" className="h-[22px] w-[22px]" strokeWidth={2} />
            {iconBack ? null : "Назад"}
          </button>
        ) : null}
        {leading}
      </div>
      {brand ? (
        <span
          className={`pointer-events-none absolute left-1/2 top-[calc(env(safe-area-inset-top)+4px)] flex h-11 -translate-x-1/2 items-center rounded-full border border-black/[0.04] bg-white/95 px-4 text-[19px] font-black tracking-tight text-ink shadow-[0_4px_16px_rgba(20,21,23,0.10)] backdrop-blur ${
            leading ? "max-[359px]:hidden" : ""
          }`}
        >
          {brand}
        </span>
      ) : null}
      <div className="relative z-30 flex shrink-0 items-center gap-2">
        {actions}
        {onProfile ? (
          <button
            type="button"
            aria-label="Профиль"
            onClick={onProfile}
            className="relative z-30 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-black/[0.05] bg-white text-ink shadow-[0_4px_16px_rgba(20,21,23,0.12)] transition duration-150 active:scale-95"
          >
            <Icon name="user" className="h-[21px] w-[21px]" />
          </button>
        ) : null}
      </div>
    </header>
  );
}

export function GlassCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={`rounded-[24px] border border-black/[0.05] bg-white shadow-[0_8px_28px_rgba(20,21,23,0.10)] ${className}`}
    >
      {children}
    </section>
  );
}

export function RoundAction({ glyph, label, onClick }: { glyph: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-[76px] flex-col items-center gap-1.5 text-ink transition active:scale-95">
      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-black/[0.05] bg-white text-xl text-ink shadow-[0_4px_16px_rgba(20,21,23,0.14)]">
        {glyph}
      </span>
      <span className="rounded-full bg-white/95 px-2.5 py-0.5 text-center text-[11px] font-semibold leading-tight text-ink shadow-[0_2px_8px_rgba(20,21,23,0.10)]">
        {label}
      </span>
    </button>
  );
}

export function TaxiArt({ view, className = "" }: { view: "front" | "top"; className?: string }) {
  return (
    <div className={`pointer-events-none relative ${className}`}>
      <Image
        src={view === "front" ? "/images/taxi-front-cutout.png" : "/images/taxi-top-cutout.png"}
        alt=""
        fill
        unoptimized
        className="object-contain drop-shadow-[0_12px_18px_rgba(20,21,23,0.16)]"
        aria-hidden="true"
      />
    </div>
  );
}

/** Светлый фон приложения с мягким тёплым акцентом. */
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
        <div className="absolute inset-x-0 bottom-0 h-[46%] bg-[radial-gradient(ellipse_at_50%_100%,rgba(255,219,77,0.26)_0%,rgba(255,219,77,0.07)_42%,rgba(242,243,245,0)_76%)]" />
      ) : null}
    </div>
  );
}
