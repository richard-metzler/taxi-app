"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; variant?: "primary" | "default" | "danger" };

/** Основная кнопка светлой темы. */
export function Button({ loading, variant = "default", className = "", children, disabled, ...rest }: BtnProps) {
  const base = "flex items-center justify-center gap-2 rounded-2xl px-5 py-4 text-base font-semibold min-h-14";
  const style =
    variant === "primary" ? "neo-btn-primary" : variant === "danger" ? "neo-btn text-danger" : "neo-btn text-ink";
  return (
    <button className={`${base} ${style} ${className}`} disabled={disabled || loading} {...rest}>
      {loading ? <Spinner className="h-5 w-5" /> : null}
      {children}
    </button>
  );
}

export function Spinner({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-label="Загрузка">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity="0.25" />
      <path d="M22 12a10 10 0 0 1-10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`neo p-4 ${className}`}>{children}</div>;
}

export function ErrorBanner({ message, onRetry }: { message: string | null; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[#D93025]/20 bg-[#FDECEA] px-4 py-3 text-sm text-[#B3261E]" role="alert">
      <span className="text-lg">⚠️</span>
      <span className="flex-1">{message}</span>
      {onRetry ? (
        <button onClick={onRetry} className="font-semibold text-[#B3261E] underline decoration-[#D93025]/40 decoration-2 underline-offset-2">
          Повторить
        </button>
      ) : null}
    </div>
  );
}

/** Индикатор отсутствия интернета. */
export function OfflineBanner() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (online) return null;
  return (
    <div className="fixed top-0 left-0 right-0 z-[2000] border-b border-[#F2C200] bg-[#FFDB4D] px-4 py-2 text-center text-sm font-semibold text-[#21201F]">
      Нет подключения к интернету. Данные синхронизируются после восстановления связи.
    </div>
  );
}

type NavItem = { href: string; label: string; icon: IconName };

export const PASSENGER_NAV: NavItem[] = [
  { href: "/home", label: "Заказ", icon: "taxi" },
  { href: "/history", label: "История", icon: "clock" },
  { href: "/settings", label: "Профиль", icon: "user" },
];

/** Нижнее меню водителя. */
export const DRIVER_NAV: NavItem[] = [
  { href: "/driver", label: "Заказы", icon: "taxi" },
  { href: "/driver/history", label: "Поездки", icon: "clock" },
  { href: "/driver/settings", label: "Профиль", icon: "user" },
];

export function BottomNav({ items = PASSENGER_NAV }: { items?: NavItem[] }) {
  const pathname = usePathname();
  // Детали заказа — часть раздела «Заказ», поэтому подсвечиваем соответствующий пункт.
  const activePath =
    pathname.startsWith("/orders/") && items.some((item) => item.href === "/home") ? "/home" : pathname;
  const matches = (href: string) => activePath === href || (href !== "/" && activePath.startsWith(`${href}/`));
  // Самый длинный совпавший путь побеждает: на /driver/history подсвечиваются «Поездки», а не «Заказы».
  const deepestHref = items.filter((item) => matches(item.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav className="safe-bottom mx-auto flex w-full max-w-md items-stretch justify-around border-t border-black/[0.05] bg-white/95 px-3 pt-1.5 shadow-[0_-6px_22px_rgba(20,21,23,0.07)] backdrop-blur-xl">
      {items.map((item) => {
        const active = matches(item.href) && item.href === deepestHref;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`group relative flex min-h-[56px] flex-1 flex-col items-center gap-1 rounded-2xl py-1.5 text-[11px] font-semibold transition-colors ${
              active ? "text-ink" : "text-[#8A8A8E] hover:text-ink"
            }`}
          >
            <span
              className={`flex h-7 w-12 items-center justify-center rounded-full transition-all duration-200 ${
                active ? "bg-[#FFDB4D]" : "bg-transparent group-active:bg-[#F2F3F5]"
              }`}
            >
              <Icon name={item.icon} className="h-[21px] w-[21px]" strokeWidth={active ? 2 : 1.7} />
            </span>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function PageHeader({ title, back }: { title: string; back?: string }) {
  return (
    <header className="flex items-center gap-3 px-4 pt-4 pb-2">
      {back ? (
        <Link href={back} className="neo-btn flex h-11 w-11 items-center justify-center text-xl" aria-label="Назад">
          <Icon name="arrow-left" className="h-5 w-5" />
        </Link>
      ) : null}
      <h1 className="text-xl font-bold">{title}</h1>
    </header>
  );
}

export function StatusPill({ text, tone = "accent" }: { text: string; tone?: "accent" | "success" | "danger" | "muted" }) {
  const color =
    tone === "success"
      ? "border-[#1E9E5A]/25 bg-[#EAF7EF] text-[#167A45]"
      : tone === "danger"
        ? "border-[#D93025]/20 bg-[#FDECEA] text-[#B3261E]"
        : tone === "muted"
          ? "border-black/[0.06] bg-[#F2F3F5] text-muted"
          : "border-[#F2C200]/60 bg-[#FFF7D6] text-ink";
  return <span className={`inline-block rounded-full border px-3 py-1 text-xs font-semibold ${color}`}>{text}</span>;
}

function ChevronIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg
      className={`h-4 w-4 shrink-0 transition-transform duration-200 ${collapsed ? "rotate-180" : ""}`}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      <path d="M5 7.5L10 12.5L15 7.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Сворачиваемая секция внутри карточки (например, водитель или детали маршрута). */
export function CollapsibleSection({
  id,
  title,
  summary,
  badge,
  collapsed,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  summary?: string | null;
  badge?: ReactNode;
  collapsed: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const contentId = `${id}-content`;
  return (
    <section className="neo-inset px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          id={`${id}-toggle`}
          aria-expanded={!collapsed}
          aria-controls={contentId}
          onClick={onToggle}
          className="flex min-h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl text-left"
        >
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold tracking-wide text-muted uppercase">{title}</div>
            {collapsed && summary ? <div className="truncate text-sm font-semibold text-ink">{summary}</div> : null}
          </div>
          <span className="neo-btn flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-ink">
            <span>{collapsed ? "Показать" : "Скрыть"}</span>
            <ChevronIcon collapsed={collapsed} />
          </span>
        </button>
        {badge ? <div className="shrink-0">{badge}</div> : null}
      </div>
      <div id={contentId} hidden={collapsed} className={collapsed ? "hidden" : "mt-2.5"}>
        {children}
      </div>
    </section>
  );
}
