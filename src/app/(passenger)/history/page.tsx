"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/shared/api";
import { useRequireAuth } from "@/shared/session";
import { formatMoney, ORDER_STATUS_TEXT, type OrderSummary } from "@/shared/types";
import { BottomNav, ErrorBanner, Spinner, StatusPill } from "@/core/widgets/ui";
import { GlassCard, TaxiArt, TuberBackdrop, TuberHeader } from "@/core/widgets/TuberUI";
import { SplashScreen } from "@/core/widgets/SplashScreen";

type Filter = "all" | "active" | "completed" | "cancelled";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "active", label: "Активные" },
  { id: "completed", label: "Завершённые" },
  { id: "cancelled", label: "Отменённые" },
];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

function toneOf(status: OrderSummary["status"]): "success" | "danger" | "accent" {
  return status === "completed" ? "success" : status === "cancelled" ? "danger" : "accent";
}

function Chevron() {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-muted" fill="none" aria-hidden="true">
      <path d="M7.5 4.5L13 10L7.5 15.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function HistoryPage() {
  const router = useRouter();
  const { user, loading } = useRequireAuth();
  const [items, setItems] = useState<OrderSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(async () => {
    setError(null);
    try {
      const { items } = await api.orders.list();
      setItems(items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось загрузить историю");
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    // setState внутри load выполняется в асинхронном колбэке, а не синхронно в эффекте.
    void Promise.resolve().then(load);
  }, [user, load]);

  if (loading || !user) {
    return <SplashScreen />;
  }

  const visible = items?.filter((o) => {
    if (filter === "all") return true;
    if (filter === "active") return o.status !== "completed" && o.status !== "cancelled";
    if (filter === "completed") return o.status === "completed";
    return o.status === "cancelled";
  });

  return (
    <main className="relative flex min-h-dvh w-full flex-col bg-[#F2F3F5] text-ink">
      <TuberBackdrop />

      <TuberHeader
        onBack={() => router.push("/home")}
        onProfile={() => router.push("/settings")}
      />

      <h1 className="relative z-10 mt-8 px-6 text-[34px] font-bold leading-tight tracking-tight">
        История поездок
      </h1>

      {/* Сегментный фильтр: активная вкладка с жёлтой линией */}
      <div className="relative z-10 mt-6 flex gap-6 overflow-x-auto border-b border-black/[0.06] px-6 scrollbar-hide" role="tablist" aria-label="Фильтр поездок">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`relative shrink-0 whitespace-nowrap pb-3 text-[15px] font-semibold transition-colors ${
              filter === f.id ? "text-ink" : "text-muted hover:text-ink"
            }`}
          >
            {f.label}
            {filter === f.id ? (
              <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-[#FFDB4D]" aria-hidden="true" />
            ) : null}
          </button>
        ))}
      </div>

      <div className="relative z-10 flex flex-1 flex-col gap-3 px-4 pb-4 pt-5">
        {error ? <ErrorBanner message={error} onRetry={load} /> : null}

        {items === null && !error ? (
          <div className="flex justify-center py-10">
            <Spinner className="h-8 w-8 text-[#21201F]" />
          </div>
        ) : null}

        {items && items.length === 0 ? (
          <GlassCard className="mt-2 flex flex-col items-center gap-3 px-6 py-8 text-center">
            <div className="pointer-events-none relative h-40 w-64">
              <TaxiArt view="front" className="h-full w-full" />
            </div>
            <div>
              <div className="text-2xl font-bold">Поездок пока нет</div>
              <div className="mt-1 text-sm text-muted">Здесь появятся ваши поездки</div>
            </div>
            <Link
              href="/home"
              className="mt-2 inline-flex min-h-12 items-center justify-center rounded-2xl bg-[#FFDB4D] px-8 text-base font-bold text-[#21201F] shadow-[0_4px_12px_rgba(20,21,23,0.10)] transition active:scale-[0.99]"
            >
              Заказать такси
            </Link>
          </GlassCard>
        ) : null}

        {items && items.length > 0 && visible?.length === 0 ? (
          <GlassCard className="p-6 text-center text-sm text-muted">В этом разделе поездок нет</GlassCard>
        ) : null}

        {visible?.map((o) => (
          <Link key={o.id} href={`/orders/${o.id}`} className="block transition-transform active:scale-[0.99]">
            <GlassCard className="p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted">{formatDate(o.createdAt)}</span>
                <StatusPill text={ORDER_STATUS_TEXT[o.status]} tone={toneOf(o.status)} />
              </div>

              <div className="mt-4 flex items-start gap-3">
                {/* Маркеры А и Б с соединительной линией */}
                <div className="flex shrink-0 flex-col items-center pt-0.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FFDB4D] text-[11px] font-black text-[#21201F]">А</span>
                  <span className="my-1 h-7 w-0.5 rounded-full bg-[#D9D9DE]" aria-hidden="true" />
                  <span className="flex h-6 w-6 items-center justify-center rounded-[8px] bg-[#21201F] text-[11px] font-black text-white">Б</span>
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-6 pt-0.5">
                  <span className="truncate text-[15px] font-medium text-ink">{o.pickupAddress}</span>
                  <span className="truncate text-[15px] font-medium text-ink">{o.destinationAddress}</span>
                </div>

                <div className="shrink-0 text-right">
                  <div className="text-2xl font-bold tracking-tight">{formatMoney(o.price)}</div>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-3 border-t border-black/[0.06] pt-3">
                <div className="min-w-0 flex-1 text-xs text-muted">
                  <div className="truncate font-semibold text-ink">{o.tariffName}</div>
                  <div className="truncate">
                    {[o.driverName, o.vehicle].filter(Boolean).join(" · ") || "Водитель не назначен"}
                  </div>
                </div>
                <Chevron />
              </div>
            </GlassCard>
          </Link>
        ))}
      </div>

      <div className="sticky bottom-0 z-40">
        <BottomNav />
      </div>
    </main>
  );
}
