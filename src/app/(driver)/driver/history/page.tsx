"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/shared/api";
import { useRequireAuth } from "@/shared/session";
import { driverStatusText, type DriverTripView } from "@/shared/driver-types";
import { formatMoney } from "@/shared/types";
import { completedIncome } from "@/core/driver-income";
import { GlassCard, TaxiArt, TuberBackdrop, TuberHeader } from "@/core/widgets/TuberUI";
import { BottomNav, DRIVER_NAV, ErrorBanner, Spinner, StatusPill } from "@/core/widgets/ui";
import { SplashScreen } from "@/core/widgets/SplashScreen";
import { Icon } from "@/core/widgets/icons";
import { useDriverLive } from "@/features/driver/DriverLive";

type Period = "today" | "week" | "all";

const PERIODS: { id: Period; label: string }[] = [
  { id: "today", label: "Сегодня" },
  { id: "week", label: "Неделя" },
  { id: "all", label: "Все" },
];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

function tripWord(count: number): string {
  if (count % 10 === 1 && count % 100 !== 11) return "поездка";
  if (count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14)) return "поездки";
  return "поездок";
}

/** Дата поездки: для завершённых — момент завершения, для отменённых — создание. */
function tripDate(trip: DriverTripView): string {
  return trip.completedAt ?? trip.createdAt;
}

/** Фильтрация по периоду ведётся по дате завершения поездки, а не по дате создания заказа. */
function inPeriod(iso: string, period: Period): boolean {
  if (period === "all") return true;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  if (period === "today") return date.toDateString() === now.toDateString();
  const weekAgo = new Date(now);
  weekAgo.setDate(now.getDate() - 7);
  return date >= weekAgo;
}

/** История поездок водителя в светлой теме. */
export default function DriverHistoryPage() {
  const router = useRouter();
  const { user } = useRequireAuth();
  const [items, setItems] = useState<DriverTripView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>("today");

  // Ошибки действий с оффером (приём/отказ) приходят из layout: заказ можно
  // принять или отклонить и прямо из этой истории, поэтому причина должна быть видна.
  const { actionError } = useDriverLive();
  const bannerError = [error, actionError].filter(Boolean).join(" · ") || null;

  const load = useCallback(async () => {
    setError(null);
    try {
      const { items } = await api.driver.history();
      setItems(items);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Не удалось загрузить поездки");
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    // setState внутри load выполняется в асинхронном колбэке, а не синхронно в эффекте.
    void Promise.resolve().then(load);
  }, [user, load]);

  if (!user) {
    return <SplashScreen />;
  }

  const filtered = (items ?? []).filter((trip) => inPeriod(tripDate(trip), period));
  const income = completedIncome(filtered);

  return (
    <main className="relative flex min-h-dvh w-full flex-col bg-[#F2F3F5] text-ink">
      <TuberBackdrop />

      <TuberHeader onBack={() => router.back()} onProfile={() => router.push("/driver/settings")} />

      <h1 className="relative z-10 mt-8 px-6 text-[34px] font-bold leading-tight tracking-tight">Поездки</h1>

      {/* Сегмент периодов: активная вкладка с жёлтой линией */}
      <div className="relative z-10 mt-6 flex gap-6 overflow-x-auto border-b border-black/[0.06] px-6 scrollbar-hide" role="tablist" aria-label="Период поездок">
        {PERIODS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={period === item.id}
            onClick={() => setPeriod(item.id)}
            className={`relative shrink-0 whitespace-nowrap pb-3 text-[15px] font-semibold transition-colors ${
              period === item.id ? "text-ink" : "text-muted hover:text-ink"
            }`}
          >
            {item.label}
            {period === item.id ? (
              <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-[#FFDB4D]" aria-hidden="true" />
            ) : null}
          </button>
        ))}
      </div>

      <div className="relative z-10 flex flex-1 flex-col gap-3 px-4 pb-4 pt-5">
        {bannerError ? (
          <ErrorBanner message={bannerError} onRetry={error ? load : undefined} />
        ) : null}

        {/* Карточка дохода */}
        <GlassCard className="relative overflow-hidden p-5">
          <TaxiArt view="top" className="absolute -right-3 -top-4 h-36 w-24 opacity-20" />
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#21201F]">Доход за период</div>
          <div className="mt-1 text-4xl font-black tracking-tight text-ink">{formatMoney(income)}</div>
          <div className="mt-2 text-sm text-muted">
            {filtered.length} {tripWord(filtered.length)}
          </div>
        </GlassCard>

        {items === null && !error ? (
          <div className="flex justify-center py-10">
            <Spinner className="h-8 w-8 text-[#21201F]" />
          </div>
        ) : null}
        {items && filtered.length === 0 ? (
          <GlassCard className="mt-2 p-6 text-center text-sm text-muted">
            Поездок за этот период нет. Выйдите на линию, чтобы принимать заказы.
          </GlassCard>
        ) : null}

        {filtered.map((trip) => (
          <GlassCard key={trip.id} className="p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted">{formatDate(tripDate(trip))}</span>
              <StatusPill
                text={driverStatusText(trip.status)}
                tone={trip.status === "completed" ? "success" : trip.status === "cancelled" ? "danger" : "accent"}
              />
            </div>

            <div className="mt-4 flex items-start gap-3">
              {/* Маркеры А и Б с соединительной линией */}
              <div className="flex shrink-0 flex-col items-center pt-0.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FFDB4D] text-[11px] font-black text-[#21201F]">А</span>
                <span className="my-1 h-7 w-0.5 rounded-full bg-[#D9D9DE]" aria-hidden="true" />
                <span className="flex h-6 w-6 items-center justify-center rounded-[8px] bg-[#21201F] text-[11px] font-black text-white">Б</span>
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-6 pt-0.5">
                <span className="truncate text-[15px] font-medium text-ink">{trip.pickupAddress}</span>
                <span className="truncate text-[15px] font-medium text-ink">{trip.destinationAddress}</span>
              </div>

              <div className="shrink-0 text-right">
                <div className="text-2xl font-bold tracking-tight text-[#21201F]">
                  {trip.status === "completed" ? formatMoney(trip.price) : "—"}
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-3 border-t border-black/[0.06] pt-3">
              <div className="min-w-0 flex-1 truncate text-xs text-muted">
                {trip.passengerName} · {trip.tariffName}
              </div>
            </div>
          </GlassCard>
        ))}
      </div>

      <div className="sticky bottom-0 z-40">
        <BottomNav items={DRIVER_NAV} />
      </div>
    </main>
  );
}