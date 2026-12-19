"use client";

import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { LatLng } from "@/core/geo";
import { buildOrderCollapsedSummary, resolveSheetSwipe, shouldAutoExpandOrderSheet } from "@/core/collapsible";
import { GlassCard, TuberBackdrop, TuberHeader } from "@/core/widgets/TuberUI";
import { Button, Spinner, StatusPill } from "@/core/widgets/ui";
import { Icon } from "@/core/widgets/icons";
import { SplashScreen } from "@/core/widgets/SplashScreen";
import { DriverCard } from "@/features/driver_tracking/DriverCard";
import { useApproachRoute } from "@/features/ride_order/useApproachRoute";
import { useOrder } from "@/features/ride_order/useOrder";
import { WaitingCountdownPill, WaitingTimer } from "@/features/waiting/WaitingTimer";
import { api, ApiError } from "@/shared/api";
import { useSession } from "@/shared/session";
import { formatDistance, formatDuration, formatMoney, ORDER_STATUS_TEXT, type OrderStatus } from "@/shared/types";

const RideMap = dynamic(() => import("@/features/map/RideMap"), { ssr: false });

/** Круглая кнопка над картой: белая поверхность с мягкой тенью. */
const ROUND_GLOW = {
  border: "1px solid rgba(33,32,31,0.05)",
  boxShadow: "0 4px 14px rgba(20,21,23,0.12)",
} as const;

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
  const [sendingExiting, setSendingExiting] = useState(false);
  const [exitingError, setExitingError] = useState("");
  const [notice, setNotice] = useState("");
  const [sheetCollapsed, setSheetCollapsed] = useState(false);
  const [flyTo, setFlyTo] = useState<{ point: LatLng; nonce: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const sheetStartYRef = useRef<number | null>(null);
  const previousStatusRef = useRef<OrderStatus | null>(null);

  const orderStatus = order?.status ?? null;
  const approachEnabled = orderStatus === "driver_assigned" || orderStatus === "driver_arriving";
  const approachRoute = useApproachRoute({
    orderId,
    enabled: approachEnabled,
    driver: order?.driver?.location ?? null,
    pickup: order?.pickup ?? null,
    initialRoute: order?.simulation?.approachRoute ?? null,
  });

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Переход к статусу, требующему действия (водитель ждёт), раскрывает свёрнутую панель.
  useEffect(() => {
    if (!orderStatus) return;
    const previous = previousStatusRef.current;
    previousStatusRef.current = orderStatus;
    if (shouldAutoExpandOrderSheet(previous, orderStatus)) {
      void Promise.resolve().then(() => setSheetCollapsed(false));
    }
  }, [orderStatus]);

  if (!orderId || orderId === "undefined" || orderId === "null") {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#F2F3F5]">
        <p className="text-ink">Ошибка: некорректный ID заказа</p>
      </main>
    );
  }
  if (!order && !error && !forbidden) return <SplashScreen />;
  if (forbidden || (!order && error)) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#F2F3F5] px-6 text-center">
        <p className="text-ink">{forbidden ? "У вас нет доступа к этому заказу" : error}</p>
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

  const handleExiting = async () => {
    if (sendingExiting || order.passengerExitingAt) return;
    setSendingExiting(true);
    setExitingError("");
    try {
      await api.orders.notifyExiting(order.id);
      await reload();
    } catch (cause) {
      setExitingError(cause instanceof ApiError ? cause.message : "Не удалось сообщить водителю");
    } finally {
      setSendingExiting(false);
    }
  };

  if (order.status === "completed") {
    const vehicle = driver?.vehicle;
    return (
      <main className="relative h-dvh w-full overflow-hidden bg-[#F2F3F5] text-ink">
        <TuberBackdrop />
        <div className="relative z-10 flex h-full flex-col overflow-y-auto">
          <TuberHeader onBack={() => router.push("/home")} onProfile={() => router.push("/settings")} />

          <section className="mt-8 flex items-start gap-4 px-6">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#FFDB4D] text-lg font-bold text-[#21201F] ring-2 ring-black/10">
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
                <div className="flex items-center gap-1 text-sm text-muted">
                  <Icon name="star" className="h-4 w-4 text-[#FFDB4D]" />
                  <span className="text-[#21201F]">{driver.rating.toFixed(1)}</span>
                </div>
              ) : null}
            </div>
            <div className="text-right">
              <div className="text-[13px] font-medium text-muted">Итоговая стоимость</div>
              <div className="text-lg font-bold">{price}</div>
            </div>
          </section>

          <GlassCard className="mx-4 mb-4 mt-auto p-6">
            <h2 className="text-center text-[32px] font-bold leading-tight">Поездка завершена</h2>
            <p className="mt-3 text-center text-base text-muted">Спасибо, что выбрали «Рядом»!</p>

            <div className="mt-5 grid grid-cols-2 gap-3 text-center">
              <div className="rounded-2xl border border-[#21201F]/10 bg-[#F2F3F5] p-3">
                <div className="text-xs text-muted">Тариф</div>
                <div className="mt-1 font-bold">{order.tariffName}</div>
              </div>
              <div className="rounded-2xl border border-[#21201F]/10 bg-[#F2F3F5] p-3">
                <div className="text-xs text-muted">В пути по расчёту</div>
                <div className="mt-1 font-bold">{formatDuration(order.durationSeconds)}</div>
              </div>
            </div>
            <div className="mt-4 text-center text-sm text-muted">
              {formatDistance(order.distanceMeters)}
              {vehicle ? ` · ${vehicle.brand} ${vehicle.model}, ${vehicle.plate}` : ""}
            </div>
            {notice ? <p className="mt-3 text-center text-sm text-[#21201F]">{notice}</p> : null}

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
      <main className="relative flex h-dvh w-full flex-col overflow-hidden bg-[#F2F3F5] text-ink">
        <TuberBackdrop />
        <div className="relative z-10 flex flex-1 flex-col">
          <TuberHeader onBack={() => router.push("/home")} onProfile={() => router.push("/settings")} />
          <section className="flex flex-1 flex-col items-center justify-center gap-4 px-6 pb-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#F2C200]/60 bg-[#FFF7D6] text-3xl">
              <Icon name="close" className="h-8 w-8 text-[#21201F]" strokeWidth={2.5} />
            </div>
            <h2 className="text-[32px] font-bold leading-tight">Заказ отменён</h2>
            <p className="max-w-xs text-[15px] leading-snug text-muted">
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

  const inProgress = order.status === "in_progress";
  const tripDriverPoint =
    inProgress && driver?.location
      ? { latitude: driver.location.latitude, longitude: driver.location.longitude }
      : null;
  const pickupPoint = { latitude: order.pickup.latitude, longitude: order.pickup.longitude };
  const focusPoint = tripDriverPoint ?? pickupPoint;
  const recenterPoint = tripDriverPoint ?? pickupPoint;
  const collapsedSummary = buildOrderCollapsedSummary(order);
  const mapCenter = driver?.location
    ? { latitude: driver.location.latitude, longitude: driver.location.longitude }
    : pickupPoint;
  const searching = order.status === "searching";

  // Свайп шапки панели — та же логика, что у общего CollapsibleSheet.
  const onSheetPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    sheetStartYRef.current = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onSheetPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (sheetStartYRef.current === null) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const action = resolveSheetSwipe(event.clientY - sheetStartYRef.current);
    sheetStartYRef.current = null;
    if (action === "collapse" && !sheetCollapsed) setSheetCollapsed(true);
    if (action === "expand" && sheetCollapsed) setSheetCollapsed(false);
  };

  const onSheetPointerCancel = (event: PointerEvent<HTMLDivElement>) => {
    sheetStartYRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleRecenter = () => {
    setFlyTo({ point: recenterPoint, nonce: Date.now() });
  };

  // На активном заказе кнопка "Назад" в шапке ведёт домой (не на тот же заказ)
  const headerBack = () => router.push("/home");

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#F2F3F5] text-ink">
      <div className="absolute inset-0 z-0">
        <RideMap
          center={mapCenter}
          provider={user?.navigator ?? "yandex"}
          pickup={order.pickup}
          destination={order.destination}
          driver={driver?.location ?? null}
          route={order.routeGeometry}
          driverRoute={approachRoute}
          showDriverRoute={approachEnabled}
          routeCutAt={tripDriverPoint}
          panelRef={panelRef}
          focusPoint={focusPoint}
          focusKey={inProgress ? "trip-driver" : "pickup"}
          flyTo={flyTo}
          collapsed={sheetCollapsed}
          layoutKey={sheetCollapsed}
        />
      </div>
      <div className="pointer-events-none relative z-10 flex h-full flex-col">
        <div className="pointer-events-none [&_button]:pointer-events-auto">
          <TuberHeader onBack={headerBack} onProfile={() => router.push("/settings")} />
        </div>

        {/* Компактная плашка статуса вместо дублирующей верхней карточки */}
        <section className="pointer-events-none mx-auto mt-4 flex w-[calc(100%-2rem)] max-w-sm flex-col items-center rounded-[24px] border border-black/[0.06] bg-white/95 px-5 py-3.5 text-center shadow-[0_8px_28px_rgba(20,21,23,0.12)] backdrop-blur-xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#F2C200]/60 bg-[#FFF7D6] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#21201F]">
            {searching ? <Spinner className="h-4 w-4" /> : null}
            {ORDER_STATUS_TEXT[order.status]}
          </span>
          <h1 className="mt-2 text-[24px] font-black leading-tight text-ink">
            {searching ? "Ищем водителя" : order.status === "in_progress" ? "Вы в пути" : order.status === "driver_waiting" ? "Водитель на месте" : "Ваш водитель в пути"}
          </h1>
          <p className="mt-1 max-w-xs text-sm text-muted">
            {statusDescription(order.status, etaMinutes)}
          </p>
          {order.status === "driver_waiting" ? (
            <div className="mt-3">
              <WaitingCountdownPill arrivedAt={order.arrivedAt} serverNow={order.serverNow} />
            </div>
          ) : null}
        </section>

        <div className="flex-1" />

        <div className="pointer-events-none flex justify-end px-4 pb-2">
          <button
            type="button"
            aria-label="Вернуться к автоцентрированию"
            onClick={handleRecenter}
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-white text-lg text-ink"
            style={ROUND_GLOW}
          >
            <Icon name="target" className="h-6 w-6" />
          </button>
        </div>

        <section ref={panelRef} className="pointer-events-auto mx-auto mb-0 w-full max-w-md">
          <GlassCard className="flex max-h-[62dvh] flex-col overflow-hidden !rounded-b-none !rounded-t-[24px] border-x-0 border-b-0 px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+16px)]">
            <div
              onPointerDown={onSheetPointerDown}
              onPointerUp={onSheetPointerUp}
              onPointerCancel={onSheetPointerCancel}
              className="-mx-4 -mt-1 flex touch-pan-x flex-col gap-2 px-4 pb-2 select-none"
            >
              <div className="mx-auto h-1.5 w-11 rounded-full bg-[#21201F]/15" aria-hidden="true" />
              <div className="flex items-center justify-between gap-3">
                {sheetCollapsed ? (
                  <button
                    type="button"
                    aria-expanded={false}
                    aria-controls="order-sheet-body"
                    onClick={() => setSheetCollapsed(false)}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span className="shrink-0 rounded-full bg-[#FFDB4D] px-2.5 py-1 text-xs font-bold text-[#21201F]">
                      {collapsedSummary.badge}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-bold text-ink">{collapsedSummary.title}</span>
                      <span className="block truncate text-xs text-muted">{collapsedSummary.subtitle}</span>
                    </span>
                  </button>
                ) : (
                  <div className="min-w-0 flex-1 text-[15px] font-bold text-ink">Детали заказа</div>
                )}

                <button
                  type="button"
                  aria-label={sheetCollapsed ? "Развернуть панель" : "Свернуть панель"}
                  aria-expanded={!sheetCollapsed}
                  aria-controls="order-sheet-body"
                  onClick={() => setSheetCollapsed(!sheetCollapsed)}
                  className="flex shrink-0 items-center gap-1.5 text-[13px] font-semibold text-[#21201F]"
                >
                  <span>{sheetCollapsed ? "Развернуть" : "Карта"}</span>
                  <Icon name="chevron-down" className={`h-4 w-4 transition-transform duration-200 ${sheetCollapsed ? "rotate-180" : ""}`} strokeWidth={2.2} />
                </button>
              </div>
            </div>

            <div
              id="order-sheet-body"
              hidden={sheetCollapsed}
              className={sheetCollapsed ? "hidden" : "flex min-h-0 flex-1 flex-col overflow-y-auto"}
            >
            {order.status === "driver_waiting" ? (
              <div
                className="mb-3 rounded-2xl border border-[#F2C200]/60 bg-[#FFF7D6] p-3"
                data-testid="passenger-waiting"
              >
                <div className="flex items-center gap-3">
                  <WaitingTimer arrivedAt={order.arrivedAt} serverNow={order.serverNow} active size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#21201F]">
                      Бесплатное ожидание
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-[#21201F]">
                      {order.passengerExitingAt
                        ? "Водитель уведомлён, что вы выходите"
                        : "Водитель на месте подачи — выходите к автомобилю"}
                    </div>
                    <div className="mt-0.5 text-xs text-[#6B6B6B]">
                      3 минуты с момента прибытия водителя
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  id="passenger-exiting"
                  onClick={() => void handleExiting()}
                  disabled={sendingExiting || Boolean(order.passengerExitingAt)}
                  className={`mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-base font-extrabold transition active:scale-[0.99] disabled:opacity-80 ${
                    order.passengerExitingAt
                      ? "border border-[#F2C200] bg-white text-[#21201F]"
                      : "bg-[#FFDB4D] text-[#21201F] shadow-[0_4px_12px_rgba(20,21,23,0.10)]"
                  }`}
                >
                  {sendingExiting ? <Spinner className="h-5 w-5" /> : null}
                  {order.passengerExitingAt ? (
                    <>
                      <Icon name="check" className="h-5 w-5" strokeWidth={2.5} />
                      Вы выходите
                    </>
                  ) : (
                    "Выхожу"
                  )}
                </button>
                {exitingError ? (
                  <p className="mt-2 text-center text-xs font-semibold text-[#21201F]" role="alert">
                    {exitingError}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted">
                  {order.finalPrice != null ? "Стоимость поездки" : "Предварительная стоимость"}
                </div>
                <div className="text-2xl font-black text-[#21201F]">{price}</div>
              </div>
              <div className="text-right">
                <div className="text-sm font-semibold text-muted">{order.tariffName}</div>
                <div className="text-xs text-muted">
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

            <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-[#21201F]/10 bg-[#F7F7F8] p-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full bg-[#FFDB4D]" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted">Откуда</div>
                  <div className="text-sm font-semibold text-ink">{order.pickup.address}</div>
                </div>
              </div>
              <div className="ml-[5px] h-3 w-px bg-[#21201F]/15" aria-hidden="true" />
              <div className="flex items-start gap-3">
                <span className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded-[4px] bg-[#21201F]" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted">Куда</div>
                  <div className="text-sm font-semibold text-ink">{order.destination.address}</div>
                </div>
              </div>
            </div>

            {error ? (
              <p className="mt-3 rounded-xl border border-[#D93025]/20 bg-[#FDECEA] px-3 py-2 text-xs text-[#B3261E]" role="status">
                Связь с сервером прервана, обновляем данные… {error}
              </p>
            ) : null}
            {notice ? <p className="mt-3 text-center text-sm text-[#21201F]" role="alert">{notice}</p> : null}

            {order.canCancel ? (
              <button
                type="button"
                onClick={() => setShowCancelModal(true)}
                disabled={isCancelling}
                className="mt-3 flex min-h-12 w-full items-center justify-center rounded-2xl border border-black/[0.06] bg-[#F2F3F5] px-4 text-sm font-bold text-[#21201F] transition active:scale-[0.99] disabled:opacity-50"
              >
                {isCancelling ? "Отменяем…" : "Отменить заказ"}
              </button>
            ) : (
              <p className="mt-3 text-center text-xs text-muted">Поездка уже началась — отмена недоступна.</p>
            )}
            </div>
          </GlassCard>
        </section>
      </div>

      {showCancelModal ? (
        <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/35 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-[28px] bg-white p-6 shadow-[0_16px_48px_rgba(20,21,23,0.22)]">
            <h3 className="mb-2 text-center text-xl font-bold text-ink">Отменить заказ?</h3>
            <p className="mb-6 text-center text-sm text-muted">Вы уверены, что хотите отменить поездку?</p>
            <div className="flex gap-3">
              <Button variant="default" className="flex-1 !rounded-2xl !bg-[#F2F3F5]" onClick={() => setShowCancelModal(false)}>
                Нет
              </Button>
              <Button variant="danger" className="flex-1 !rounded-2xl !border-[#D93025]/20 !bg-[#FDECEA] !text-[#B3261E]" onClick={() => void handleCancel()} loading={isCancelling}>
                Да, отменить
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}