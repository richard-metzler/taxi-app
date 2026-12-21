"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { api, ApiError, type AddressSuggestion } from "@/shared/api";
import { useRequireAuth } from "@/shared/session";
import { formatDuration, formatMoney, type EstimateView, type Place } from "@/shared/types";
import type { LatLng } from "@/core/geo";
import { ErrorBanner, Spinner } from "@/core/widgets/ui";
import { SplashScreen } from "@/core/widgets/SplashScreen";
import { buildHomeCollapsedSummary, resolveSheetSwipe } from "@/core/collapsible";
import { GlassCard, TaxiArt, TuberBackdrop, TuberHeader } from "@/core/widgets/TuberUI";
import { Icon } from "@/core/widgets/icons";
import { AddressInput } from "@/features/addresses/AddressInput";
import { OrderDetailsSheet } from "@/features/ride_order/OrderDetailsSheet";
import { useGeolocation } from "@/features/home/useGeolocation";

const RideMap = dynamic(() => import("@/features/map/RideMap"), { ssr: false });

const DEFAULT_CENTER: LatLng = { latitude: 56.4846, longitude: 84.9476 };
const CATEGORIES = ["ТАКСИ", "ДОСТАВКА"];

const ROUND_GLOW = {
  border: "1px solid rgba(33,32,31,0.05)",
  boxShadow: "0 4px 16px rgba(20,21,23,0.12)",
};

export default function HomePage() {
  const router = useRouter();
  const { user, loading } = useRequireAuth();
  const geo = useGeolocation();

  const [pickup, setPickup] = useState<Place | null>(null);
  const [pickupText, setPickupText] = useState("");
  const [destination, setDestination] = useState<Place | null>(null);
  const [destinationText, setDestinationText] = useState("");
  const [estimate, setEstimate] = useState<EstimateView | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [availableDrivers, setAvailableDrivers] = useState<number | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flyTo, setFlyTo] = useState<{ point: LatLng; nonce: number } | null>(null);
  const [checkingActive, setCheckingActive] = useState(true);
  const [selectedTariffId, setSelectedTariffId] = useState<string | null>(null);
  const [sheetCollapsed, setSheetCollapsed] = useState(false);
  const [category, setCategory] = useState("ТАКСИ");
  const [arrivalTime, setArrivalTime] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Редактирование адресов: панель вытягивается вверх, без отдельного окна.
  const [activeInput, setActiveInput] = useState<"pickup" | "destination" | null>(null);

  const sheetStartYRef = useRef<number | null>(null);
  const panelWrapRef = useRef<HTMLDivElement>(null);
  // Последняя автоматически рассчитанная пара адресов — защита от повторного запроса при ошибке.
  const autoEstimateKeyRef = useRef("");

  // Восстановление активного заказа
  useEffect(() => {
    if (!user) return;
    api.orders
      .active()
      .then(({ orderId }) => {
        if (orderId) router.replace(`/orders/${orderId}`);
        else setCheckingActive(false);
      })
      .catch(() => setCheckingActive(false));
  }, [user, router]);

  // Получение статуса свободных машин
  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const { count } = await api.system.getStatus();
        setAvailableDrivers(count);
      } catch {
        // Статус необязателен — карта и заказ работают и без него.
      }
    };
    void fetchStatus();
    const interval = setInterval(fetchStatus, 10000);
    return () => clearInterval(interval);
  }, []);

  const applyPickupFromPoint = useCallback(async (p: LatLng) => {
    setEstimate(null);
    setSelectedTariffId(null);
    autoEstimateKeyRef.current = "";
    try {
      const { item } = await api.geocode.reverse(p.latitude, p.longitude);
      const address = item?.address || "Моё местоположение";
      setPickup({ address, latitude: p.latitude, longitude: p.longitude });
      setPickupText(address);
    } catch {
      const address = "Моё местоположение";
      setPickup({ address, latitude: p.latitude, longitude: p.longitude });
      setPickupText(address);
    }
  }, []);

  /** Кнопка «Моё местоположение»: центрируем карту и подставляем GPS-точку как адрес подачи. */
  const onLocate = async () => {
    const p = await geo.locate();
    if (!p) return;
    // Точку и команду центрирования ставим сразу (в одном батче), а адрес
    // уточняем обратным геокодированием — координаты при этом не меняются,
    // поэтому автоподгонка не перебьёт центрирование.
    setEstimate(null);
    setSelectedTariffId(null);
    autoEstimateKeyRef.current = "";
    setPickup({ address: "Моё местоположение", latitude: p.latitude, longitude: p.longitude });
    setPickupText("Моё местоположение");
    setFlyTo({ point: p, nonce: Date.now() });
    void applyPickupFromPoint(p);
  };

  // Первичное определение местоположения (при загрузке)
  useEffect(() => {
    if (!user || checkingActive) return;

    // Запрашиваем GPS один раз при загрузке
    geo
      .locate()
      .then((p) => {
        if (!p) return;
        if (!pickup) {
          setEstimate(null);
          autoEstimateKeyRef.current = "";
          setPickup({ address: "Моё местоположение", latitude: p.latitude, longitude: p.longitude });
          setPickupText("Моё местоположение");
          void applyPickupFromPoint(p);
        }
        setFlyTo({ point: p, nonce: Date.now() });
      })
      .catch((err) => {
        console.error("Ошибка GPS при загрузке:", err);
      });
    // geo и pickup намеренно не в зависимостях: иначе смена точки вызвала бы повторный запрос разрешения.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, checkingActive]);

  const selectPlace = (s: AddressSuggestion, kind: "pickup" | "destination") => {
    const place: Place = { address: s.address, latitude: s.latitude, longitude: s.longitude };
    setEstimate(null);
    setSelectedTariffId(null);
    autoEstimateKeyRef.current = "";
    if (kind === "pickup") {
      setPickup(place);
      setPickupText(s.address);
    } else {
      setDestination(place);
      setDestinationText(s.address);
    }
    // Центрированием управляет fitBounds по точкам/маршруту с учётом высоты панели,
    // поэтому отдельный flyTo здесь не нужен — он перебил бы центрирование.
    setActiveInput(null);
  };

  const buildRoute = useCallback(async () => {
    if (!pickup || !destination) return;
    setError(null);
    setEstimating(true);
    try {
      const res = await api.fare.estimate(pickup, destination);
      setEstimate(res);
      setSelectedTariffId(res.tariffs[0]?.id ?? null);
    } catch (err) {
      setEstimate(null);
      setSelectedTariffId(null);
      setError(err instanceof ApiError ? err.message : "Не удалось рассчитать маршрут");
    } finally {
      setEstimating(false);
    }
  }, [pickup, destination]);

  // Как в приложении такси: после выбора точки назначения маршрут и тарифы
  // считаются автоматически, без отдельного нажатия «Построить маршрут».
  useEffect(() => {
    if (!pickup || !destination || activeInput || estimate || estimating) return;
    const key = `${pickup.latitude},${pickup.longitude}|${destination.latitude},${destination.longitude}`;
    if (autoEstimateKeyRef.current === key) return;
    autoEstimateKeyRef.current = key;
    void buildRoute();
  }, [pickup, destination, activeInput, estimate, estimating, buildRoute]);

  const placeOrder = async () => {
    if (!estimate || !selectedTariffId || category !== "ТАКСИ") return;
    setOrdering(true);
    setError(null);
    try {
      const res = await api.orders.create(estimate.estimateId, selectedTariffId);
      const orderId = res.orderId || (res as any).id;
      if (!orderId) throw new Error("Ошибка сервера");
      router.push(`/orders/${orderId}`);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Не удалось создать заказ";
      setError(message);
      setOrdering(false);
    }
  };

  const fitKey = useMemo(
    () =>
      estimate
        ? `route-${estimate.estimateId}`
        : pickup && destination
          ? `pts-${pickup.latitude}-${destination.latitude}`
          : "",
    [estimate, pickup, destination],
  );

  // Время прибытия считаем на клиенте, чтобы не ломать гидратацию.
  useEffect(() => {
    void Promise.resolve().then(() => {
      setArrivalTime(
        estimate
          ? new Date(Date.now() + estimate.durationSeconds * 1000).toLocaleTimeString("ru-RU", {
              hour: "2-digit",
              minute: "2-digit",
            })
          : null,
      );
    });
  }, [estimate]);

  const visibleTariffs = useMemo(() => {
    if (!estimate || category === "ДОСТАВКА") return [];
    return estimate.tariffs;
  }, [estimate, category]);

  const chooseCategory = (next: string) => {
    setCategory(next);
    if (next === "ДОСТАВКА") return;
    if (estimate?.tariffs.length && !estimate.tariffs.some((t) => t.id === selectedTariffId)) {
      setSelectedTariffId(estimate.tariffs[0].id);
    }
  };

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

  if (loading || !user || checkingActive) {
    return <SplashScreen />;
  }

  const selectedTariff = estimate?.tariffs.find((t) => t.id === selectedTariffId);
  const collapsedSummary = buildHomeCollapsedSummary({ pickup, destination, estimate, selectedTariffId });
  const panelTitle = estimate ? "Выберите тариф" : "Куда поедем?";
  const showBack = Boolean(activeInput || estimate);
  const handleHeaderBack = () => {
    if (activeInput) {
      setActiveInput(null);
      return;
    }
    if (estimate) {
      setEstimate(null);
      setSelectedTariffId(null);
      setActiveInput("destination");
    }
  };
  const ctaLabel =
    category !== "ТАКСИ"
      ? "Доставка скоро"
      : estimate
        ? ordering
          ? "Оформляем…"
          : "Заказать"
        : estimating
          ? "Считаем маршрут…"
          : "Построить маршрут";

  return (
    <main className="relative flex h-dvh w-full flex-col overflow-hidden bg-[#F2F3F5] text-ink">
      <TuberBackdrop />

      {/* Карта в собственном слое, чтобы её маркеры и контролы не перекрывали кнопки */}
      <div className="absolute inset-0 z-0">
        <RideMap
          center={DEFAULT_CENTER}
          provider={user.navigator}
          pickup={pickup}
          destination={destination}
          userLocation={geo.position}
          route={estimate?.routeGeometry ?? null}
          pickupDraggable={!estimate}
          onPickupDragEnd={applyPickupFromPoint}
          fitKey={fitKey}
          flyTo={flyTo}
          panelRef={panelWrapRef}
          collapsed={sheetCollapsed}
        />
      </div>

      <TuberHeader
        onBack={showBack ? handleHeaderBack : undefined}
        onProfile={() => router.push("/settings")}
        iconBack
        leading={
          availableDrivers !== null ? (
            <div
              className="flex h-11 items-center gap-2 rounded-full border border-black/[0.05] bg-white px-3.5 shadow-[0_4px_16px_rgba(20,21,23,0.12)]"
              aria-label={`Свободных машин рядом: ${availableDrivers}`}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${availableDrivers > 0 ? "bg-[#1E9E5A]" : "bg-[#D9D9DE]"}`}
                aria-hidden="true"
              />
              <Icon name="car" className="h-[18px] w-[18px] text-ink" />
              {availableDrivers > 0 ? <span className="text-sm font-bold tabular-nums text-ink">{availableDrivers}</span> : null}
            </div>
          ) : null
        }
        actions={
          <button
            type="button"
            aria-label="Моё местоположение"
            onClick={onLocate}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-ink transition active:scale-95 disabled:opacity-50"
            style={ROUND_GLOW}
            disabled={geo.loading}
          >
            {geo.loading ? <Spinner className="h-5 w-5 text-[#21201F]" /> : <Icon name="target" className="h-[21px] w-[21px]" />}
          </button>
        }
      />

      {/* Ошибка расчёта или заказа — видна независимо от состояния нижней панели */}
      {error ? (
        <div className="absolute left-4 right-4 top-[calc(env(safe-area-inset-top)+72px)] z-[1000]">
          <ErrorBanner message={error} />
        </div>
      ) : null}

      {/* Нижняя белая панель заказа. При редактировании адресов вытягивается вверх. */}
      <div
        ref={panelWrapRef}
        className={`pointer-events-none relative z-[1000] mt-auto flex flex-col transition-[max-height] duration-300 ease-out ${
          activeInput ? "min-h-[74dvh] max-h-[90dvh]" : sheetCollapsed ? "" : "max-h-[66dvh]"
        }`}
      >
        <GlassCard className="pointer-events-auto mx-0 mb-0 flex min-h-0 flex-1 flex-col overflow-hidden !rounded-t-[28px] !rounded-b-none border-x-0 border-b-0 shadow-[0_-8px_30px_rgba(20,21,23,0.12)]">
          <div
            onPointerDown={onSheetPointerDown}
            onPointerUp={onSheetPointerUp}
            onPointerCancel={onSheetPointerCancel}
            className="flex touch-pan-x flex-col gap-2 px-5 pt-2.5 select-none"
          >
            <div className="mx-auto h-1.5 w-11 rounded-full bg-[#21201F]/15" aria-hidden="true" />
            <div className="flex items-center justify-between gap-3 pb-1">
              {sheetCollapsed ? (
                <button
                  type="button"
                  aria-expanded={false}
                  aria-controls="home-order-sheet-body"
                  onClick={() => setSheetCollapsed(false)}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  {collapsedSummary.badge ? (
                    <span className="shrink-0 rounded-full bg-[#FFDB4D] px-2.5 py-1 text-xs font-extrabold text-[#21201F]">
                      {collapsedSummary.badge}
                    </span>
                  ) : null}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold text-ink">{collapsedSummary.title}</span>
                    {collapsedSummary.subtitle ? (
                      <span className="block truncate text-xs text-muted">{collapsedSummary.subtitle}</span>
                    ) : null}
                  </span>
                </button>
              ) : (
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <div className="truncate text-[22px] font-extrabold leading-tight tracking-tight text-ink">
                      {activeInput === "pickup" ? "Откуда поедем?" : panelTitle}
                    </div>
                    {arrivalTime && !activeInput ? (
                      <span className="shrink-0 text-[12px] font-medium text-muted">в пути до {arrivalTime}</span>
                    ) : null}
                  </div>
                </div>
              )}

              <button
                type="button"
                id="home-order-sheet-toggle"
                aria-label={activeInput ? "Закрыть ввод адресов" : sheetCollapsed ? "Развернуть панель" : "Свернуть панель"}
                aria-expanded={activeInput ? true : !sheetCollapsed}
                aria-controls="home-order-sheet-body"
                onClick={() => (activeInput ? setActiveInput(null) : setSheetCollapsed(!sheetCollapsed))}
                className="flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-[#F2F3F5] px-3 py-1.5 text-[13px] font-semibold text-[#21201F] transition active:scale-95"
              >
                <span>{activeInput ? "Готово" : sheetCollapsed ? "Развернуть" : "Карта"}</span>
                <Icon
                  name="chevron-down"
                  className={`h-4 w-4 transition-transform duration-200 ${sheetCollapsed ? "rotate-180" : ""}`}
                  strokeWidth={2.2}
                />
              </button>
            </div>
          </div>

          <div
            id="home-order-sheet-body"
            hidden={sheetCollapsed}
            className={sheetCollapsed ? "hidden" : "flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-5 pb-4"}
          >
            {geo.error && !pickup && !estimate && (
              <div className="flex items-center justify-between rounded-2xl border border-[#F2C200]/60 bg-[#FFF7D6] p-3 text-sm text-[#21201F]">
                <span>Не удалось определить местоположение</span>
                <button onClick={onLocate} className="font-bold underline">
                  Повторить
                </button>
              </div>
            )}

            {/* Режим ввода адресов: только поиск и подсказки, без тарифов и кнопки заказа */}
            {activeInput ? (
              <div className="relative z-10 flex flex-1 flex-col gap-3">
                <div className="flex flex-col gap-2.5">
                  <AddressInput
                    label=""
                    icon={<span className="block h-3 w-3 rounded-full bg-[#FFDB4D] ring-4 ring-[#FFDB4D]/25" />}
                    placeholder="Адрес отправления"
                    value={pickupText}
                    near={geo.position ?? pickup}
                    autoFocus={activeInput === "pickup"}
                    onTextChange={(t) => {
                      setPickupText(t);
                      setPickup(null);
                      setEstimate(null);
                      setSelectedTariffId(null);
                      autoEstimateKeyRef.current = "";
                    }}
                    onSelect={(s) => selectPlace(s, "pickup")}
                  />
                  <AddressInput
                    label=""
                    icon={<span className="block h-3 w-3 rounded-[3px] bg-[#21201F] ring-4 ring-[#21201F]/10" />}
                    placeholder="Адрес назначения"
                    value={destinationText}
                    near={pickup ?? geo.position}
                    autoFocus={activeInput === "destination"}
                    onTextChange={(t) => {
                      setDestinationText(t);
                      setDestination(null);
                      setEstimate(null);
                      setSelectedTariffId(null);
                      autoEstimateKeyRef.current = "";
                    }}
                    onSelect={(s) => selectPlace(s, "destination")}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void onLocate();
                    setActiveInput(null);
                  }}
                  className="flex items-center gap-3 rounded-[20px] border border-black/[0.05] bg-[#F7F7F8] p-3.5 text-left transition active:scale-[0.99] active:bg-[#F2F3F5]"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#21201F] shadow-[0_2px_8px_rgba(20,21,23,0.08)]">
                    <Icon name="target" className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-bold text-ink">Моё местоположение</span>
                    <span className="block text-xs text-muted">Определим адрес по GPS</span>
                  </span>
                </button>

                <p className="px-1 text-xs leading-relaxed text-muted">
                  Начните вводить улицу и дом — подсказки появятся по мере ввода. Точку подачи можно перетащить на карте.
                </p>
              </div>
            ) : (
              <>
                {/* Адреса: маркеры палитры и крупный жирный текст */}
                <div className="relative flex flex-col">
                  <span className="absolute bottom-7 left-[6px] top-7 w-px bg-[#21201F]/15" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => setActiveInput("pickup")}
                    className="relative flex items-center gap-3.5 py-2.5 text-left"
                  >
                    <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-[#FFDB4D] ring-4 ring-[#FFDB4D]/25" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-[17px] font-bold text-ink">
                      {pickupText || "Адрес отправления"}
                    </span>
                    <span className="shrink-0 rounded-full border border-[#21201F]/10 bg-[#F2F3F5] px-3 py-1.5 text-[12px] font-semibold text-muted">
                      Подъезд
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveInput("destination")}
                    className="relative flex items-center gap-3.5 py-2.5 text-left"
                  >
                    <span className="h-3.5 w-3.5 shrink-0 rounded-[4px] bg-[#21201F] ring-4 ring-[#21201F]/10" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-[17px] font-bold text-ink">
                      {destinationText || "Куда едем?"}
                      {estimate ? <span className="font-medium text-muted"> · {formatDuration(estimate.durationSeconds)}</span> : null}
                    </span>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#21201F]/10 bg-[#F2F3F5] text-ink">
                      <Icon name="plus" className="h-[18px] w-[18px]" strokeWidth={2.2} />
                    </span>
                  </button>
                </div>

                {/* Категории тарифов */}
                <div className="flex gap-6 border-b border-[#21201F]/10">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => chooseCategory(c)}
                      className={`relative pb-2.5 text-[14px] font-bold tracking-wide transition-colors ${
                        category === c ? "text-[#21201F]" : "text-muted"
                      }`}
                    >
                      {c}
                      {category === c ? (
                        <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-[#FFDB4D]" aria-hidden="true" />
                      ) : null}
                    </button>
                  ))}
                </div>

                {/* Тарифы */}
                {estimating ? (
                  <div className="flex gap-2.5 overflow-hidden pb-1" aria-label="Считаем тарифы">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="skeleton h-[142px] min-w-[126px] rounded-[22px]" />
                    ))}
                  </div>
                ) : !estimate ? (
                  <p className="rounded-[18px] bg-[#F7F7F8] px-4 py-3 text-center text-sm leading-snug text-muted">
                    Укажите адрес назначения — маршрут, время и тарифы рассчитаются автоматически
                  </p>
                ) : visibleTariffs.length === 0 ? (
                  <p className="rounded-[18px] bg-[#F7F7F8] px-4 py-3 text-center text-sm text-muted">
                    Для этой категории тарифов пока нет предложений
                  </p>
                ) : (
                  <div className="-mx-5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-5 pb-1 scrollbar-hide">
                    {visibleTariffs.map((t) => {
                      const selected = selectedTariffId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTariffId(t.id)}
                          aria-pressed={selected}
                          className={`relative flex min-w-[126px] snap-start flex-col rounded-[22px] border-2 p-3 text-left transition-all duration-150 active:scale-[0.98] ${
                            selected
                              ? "border-[#21201F] bg-white shadow-[0_6px_18px_rgba(20,21,23,0.10)]"
                              : "border-transparent bg-[#F2F3F5]"
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span className="rounded-full bg-[#FFDB4D] px-2 py-0.5 text-[11px] font-bold text-[#21201F]">
                              {formatDuration(t.pickupEtaSeconds)}
                            </span>
                            {selected ? (
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#21201F] text-white">
                                <Icon name="check" className="h-3 w-3" strokeWidth={2.6} />
                              </span>
                            ) : (
                              <span className="h-5 w-5" aria-hidden="true" />
                            )}
                          </div>
                          <TaxiArt view="front" className="my-1 h-[50px] w-full" />
                          <span className="w-full truncate text-sm font-bold text-ink">{t.name}</span>
                          <span className="mt-0.5 text-[19px] font-extrabold leading-tight tracking-tight text-ink">
                            {formatMoney(t.price)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </GlassCard>

        {/* Нижняя панель действий: основная кнопка и круглая кнопка деталей */}
        {sheetCollapsed || activeInput ? null : (
          <GlassCard className="pointer-events-auto mx-0 mb-0 flex items-center gap-2.5 border-x-0 border-b-0 border-t border-black/[0.05] !rounded-none px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)] shadow-none">
            <button
              type="button"
              onClick={estimate ? placeOrder : buildRoute}
              disabled={
                ordering ||
                (estimate
                  ? category !== "ТАКСИ" || !selectedTariff
                  : !pickup || !destination || estimating || category !== "ТАКСИ")
              }
              className="flex h-[54px] flex-1 items-center justify-center gap-2 rounded-[18px] bg-[#FFDB4D] text-[17px] font-extrabold text-[#21201F] shadow-[0_6px_18px_rgba(242,194,0,0.32)] transition duration-150 active:scale-[0.99] active:bg-[#F5CF3D] disabled:shadow-none disabled:opacity-45"
            >
              {ordering || estimating ? <Spinner className="h-5 w-5" /> : null}
              {ctaLabel}
            </button>
            <button
              type="button"
              aria-label="Детали заказа"
              disabled={!estimate}
              onClick={() => setDetailsOpen(true)}
              className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-full bg-[#F2F3F5] text-ink transition active:scale-95 disabled:opacity-40"
              style={ROUND_GLOW}
            >
              <Icon name="sliders" className="h-[22px] w-[22px]" />
            </button>
          </GlassCard>
        )}
      </div>

      <OrderDetailsSheet
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        pickupText={pickupText}
        destinationText={destinationText}
        tariff={category === "ТАКСИ" ? (selectedTariff ?? null) : null}
        onOrder={placeOrder}
        ordering={ordering}
      />
    </main>
  );
}
