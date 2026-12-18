"use client";

import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GlassCard, TaxiArt, TuberBackdrop, TuberHeader } from "@/core/widgets/TuberUI";
import { Button, Spinner } from "@/core/widgets/ui";
import { SplashScreen } from "@/core/widgets/SplashScreen";
import { DriverCard } from "@/features/driver_tracking/DriverCard";
import { useOrder } from "@/features/ride_order/useOrder";
import { api, ApiError } from "@/shared/api";
import { useSession } from "@/shared/session";
import { formatDistance, formatDuration, formatMoney, ORDER_STATUS_TEXT } from "@/shared/types";

const RideMap = dynamic(() => import("@/features/map/RideMap"), { ssr: false });

function statusDescription(status: string, etaMinutes: number | null): string {
  switch (status) {
    case "searching":
      return "Подбираем ближайшего свободного водителя. Обычно это занимает несколько секунд.";
    case "driver_assigned":
      return "Водитель принял заказ и готовится выехать к вам.";
    case "driver_arriving":
      return etaMinutes ? `Водитель направляется к вам. Ориентировочно через ${formatDuration(etaMinutes * 60)}.` : "Водитель направляется к вам.";
    case "driver_waiting":
      return "Водитель уже на месте подачи и ожидает вас.";
    case "in_progress":
      return "Вы в пути. Следите за маршрутом на карте.";
    default:
      return "";
  }
}

/** Экран активного заказа: карта, статус сервера, водитель и отмена. */
export default function OrderPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useSession();
  const orderId = params.id as string;
  const { order, error, forbidden, reload } = useOrder(orderId);

  const [showCancelModal, setShowCancelModal] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [notice, setNotice] = useState("");
  const panelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!orderId || orderId === "undefined" || orderId === "null") {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#07071A]">
        <p className="text-white">Ошибка: некорректный ID заказа</p>
      </main>
    );
  }
  if (!order && !error && !forbidden) return <SplashScreen />;
  if (forbidden || (!order && error)) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#07071A] px-6 text-center">
        <p className="text-white">{forbidden ? "У вас нет доступа к этому заказу" : error}</p>
        <Button onClick={() => router.push("/home")}>На главную</Button>
      </main>
    );
  }
  if (!order) return <SplashScreen />;

  const driver = order.driver;
  const price = formatMoney(order.finalPrice ?? order.estimatedPrice);
  const etaMinutes = driver?.etaSeconds != null ? Math.max(1, Math.round(driver.etaSeconds / 60)) : null;

  const handleCancel = async () => {
    setShowCancelModal(false);
    setIsCancelling(true);
    setNotice("");
    try {
      await api.orders.cancel(order.id);
      await reload();
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.message : "Не удалось отменить заказ");
    } finally {
      setIsCancelling(false);
    }
  };

  if (order.status === "completed") {
    const vehicle = driver?.vehicle;
    return (
      <main className="relative h-dvh w-full overflow-hidden bg-[linear-gradient(180deg,#1C4283_0%,#5093D6_52%,#153A90_100%)] text-white">
        <div className="relative z-10 flex h-full flex-col overflow-y-auto">
          <TuberHeader onBack={() => router.push("/home")} onProfile={() => router.push("/settings")} />

          <section className="mt-8 flex items-start gap-4 px-6">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#FFC400] text-lg font-bold text-[#123] ring-2 ring-white/40">
              {driver?.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={driver.photoUrl} alt={driver.name} className="h-full w-full object-cover" />
              ) : (
                driver?.name.charAt(0).toUpperCase() ?? "Р"
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-lg font-bold">{driver?.name ?? "Поездка завершена"}</div>
              {driver ? (
                <div className="flex items-center gap-1 text-sm text-white/85">
                  <span className="text-[#FFC400]">★</span> {driver.rating.toFixed(1)}
                </div>
              ) : null}
            </div>
            <div className="text-right">
              <div className="text-[13px] font-medium text-white/75">Итоговая стоимость</div>
              <div className="text-lg font-bold">{price}</div>
            </div>
          </section>

          <div className="relative mx-auto my-4 h-[220px] w-[280px] max-w-full shrink-0">
            <TaxiArt view="top" className="h-full w-full" />
          </div>

          <GlassCard className="mx-4 mb-4 mt-auto p-6">
            <h2 className="text-center text-[32px] font-bold leading-tight">Поездка завершена</h2>
            <p className="mt-3 text-center text-base text-white/80">Спасибо, что выбрали «Рядом»!</p>

            <div className="mt-5 grid grid-cols-2 gap-3 text-center">
              <div className="rounded-2xl border border-white/20 bg-white/10 p-3">
                <div className="text-xs text-white/60">Тариф</div>
                <div className="mt-1 font-bold">{order.tariffName}</div>
              </div>
              <div className="rounded-2xl border border-white/20 bg-white/10 p-3">
                <div className="text-xs text-white/60">В пути по расчёту</div>
                <div className="mt-1 font-bold">{formatDuration(order.durationSeconds)}</div>
              </div>
            </div>
            <div className="mt-4 text-center text-sm text-white/70">
              {formatDistance(order.distanceMeters)}
              {vehicle ? ` · ${vehicle.brand} ${vehicle.model}, ${vehicle.plate}` : ""}
            </div>
            {notice ? <p className="mt-3 text-center text-sm text-[#FF8A8A]">{notice}</p> : null}

            <Button variant="primary" className="mt-6 w-full" onClick={() => router.push("/home")}>
              Новый заказ
            </Button>
          </GlassCard>
        </div>
      </main>
    );
  }

  if (order.status === "cancelled") {
    return (
      <main className="relative flex h-dvh w-full flex-col overflow-hidden bg-[#07071A] text-white">
        <TuberBackdrop />
        <div className="relative z-10 flex flex-1 flex-col">
          <TuberHeader onBack={() => router.push("/home")} onProfile={() => router.push("/settings")} />
          <section className="flex flex-1 flex-col items-center justify-center gap-4 px-6 pb-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#FFC400]/60 bg-[#FFC400]/10 text-3xl">
              ✕
            </div>
            <h2 className="text-[32px] font-bold leading-tight">Заказ отменён</h2>
            <p className="max-w-xs text-[15px] leading-snug text-white/70">
              {order.cancelReason ?? "Поездка отменена. Можно сразу оформить новую."}
            </p>
            <Button variant="primary" className="mt-2 w-full max-w-xs !rounded-2xl" onClick={() => router.push("/home")}>
              Новый заказ
            </Button>
          </section>
        </div>
      </main>
    );
  }

  const approachRoute =
    (order.status === "driver_assigned" || order.status === "driver_arriving") &&
    Array.isArray(order.simulation?.approachRoute) &&
    order.simulation.approachRoute.length > 1
      ? (order.simulation.approachRoute as [number, number][])
      : null;
  const mapCenter = driver?.location
    ? { latitude: driver.location.latitude, longitude: driver.location.longitude }
    : { latitude: order.pickup.latitude, longitude: order.pickup.longitude };
  const searching = order.status === "searching";

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#07071A] text-white">
      <div className="absolute inset-0 z-0">
        <RideMap
          center={mapCenter}
          provider={user?.navigator ?? "yandex"}
          pickup={order.pickup}
          destination={order.destination}
          driver={driver?.location ?? null}
          route={order.routeGeometry}
          driverRoute={approachRoute}
          showDriverRoute={Boolean(approachRoute)}
          panelRef={panelRef}
          focusPoint={order.pickup}
        />
      </div>
      <div
        className="pointer-events-none absolute inset-0 z-[1]"
        aria-hidden="true"
        style={{
          background:
            "linear-gradient(180deg, rgba(7,7,26,0.94) 0%, rgba(7,7,26,0.35) 24%, rgba(7,7,26,0.08) 48%, rgba(7,7,26,0.76) 100%)",
        }}
      />

      <div className="relative z-10 flex h-full flex-col">
        <TuberHeader onBack={() => router.push("/home")} onProfile={() => router.push("/settings")} />

        <section className="mt-5 flex flex-col items-center px-8 text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#FFC400]/45 bg-[#FFC400]/10 px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#FFC400]">
            {searching ? <Spinner className="h-4 w-4" /> : null}
            {ORDER_STATUS_TEXT[order.status]}
          </span>
          <h1 className="mt-3 text-[28px] font-black leading-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.7)]">
            {searching ? "Ищем водителя" : order.status === "in_progress" ? "Вы в пути" : order.status === "driver_waiting" ? "Водитель на месте" : "Ваш водитель в пути"}
          </h1>
          <p className="mt-1 max-w-xs text-sm text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)]">
            {statusDescription(order.status, etaMinutes)}
          </p>
        </section>

        <div className="flex-1" />

        <section ref={panelRef} className="mx-auto mb-3 w-[calc(100%-1.5rem)] max-w-md">
          <GlassCard className="max-h-[62dvh] overflow-y-auto p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/55">
                  {order.finalPrice != null ? "Стоимость поездки" : "Предварительная стоимость"}
                </div>
                <div className="text-2xl font-black text-[#FFC400]">{price}</div>
              </div>
              <div className="text-right">
                <div className="text-sm font-semibold text-white/90">{order.tariffName}</div>
                <div className="text-xs text-white/60">
                  {formatDistance(order.distanceMeters)} · {formatDuration(order.durationSeconds)}
                </div>
              </div>
            </div>

            {driver ? (
              <div className="mt-3">
                <DriverCard
                  driver={driver}
                  showEta={order.status === "driver_assigned" || order.status === "driver_arriving"}
                />
              </div>
            ) : null}

            <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-white/15 bg-white/5 p-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full bg-[#FFC400]" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/50">Откуда</div>
                  <div className="text-sm font-semibold text-white">{order.pickup.address}</div>
                </div>
              </div>
              <div className="ml-[5px] h-3 w-px bg-white/25" aria-hidden="true" />
              <div className="flex items-start gap-3">
                <span className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded-sm bg-white" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/50">Куда</div>
                  <div className="text-sm font-semibold text-white">{order.destination.address}</div>
                </div>
              </div>
            </div>

            {error ? (
              <p className="mt-3 rounded-xl border border-[#FFC400]/30 bg-[#FFC400]/10 px-3 py-2 text-xs text-[#FFC400]" role="status">
                Связь с сервером прервана, обновляем данные… {error}
              </p>
            ) : null}
            {notice ? <p className="mt-3 text-center text-sm text-[#FF8A8A]" role="alert">{notice}</p> : null}

            {order.canCancel ? (
              <button
                type="button"
                onClick={() => setShowCancelModal(true)}
                disabled={isCancelling}
                className="mt-3 flex min-h-12 w-full items-center justify-center rounded-2xl border border-red-400/30 bg-red-500/10 px-4 text-sm font-bold text-[#FF8A8A] transition active:scale-[0.99] disabled:opacity-50"
              >
                {isCancelling ? "Отменяем…" : "Отменить заказ"}
              </button>
            ) : (
              <p className="mt-3 text-center text-xs text-white/55">Поездка уже началась — отмена недоступна.</p>
            )}
          </GlassCard>
        </section>
      </div>

      {showCancelModal ? (
        <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="neo w-full max-w-sm rounded-3xl p-6">
            <h3 className="mb-2 text-center text-xl font-bold">Отменить заказ?</h3>
            <p className="mb-6 text-center text-sm text-white/70">Вы уверены, что хотите отменить поездку?</p>
            <div className="flex gap-3">
              <Button variant="default" className="flex-1" onClick={() => setShowCancelModal(false)}>
                Нет
              </Button>
              <Button variant="danger" className="flex-1" onClick={() => void handleCancel()} loading={isCancelling}>
                Да, отменить
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
