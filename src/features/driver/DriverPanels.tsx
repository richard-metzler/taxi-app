"use client";

import type { ReactNode } from "react";
import { formatPhone, isMaxPhone } from "@/core/phone";
import { buildNavigatorUrl } from "@/core/navigator-links";
import { DRIVER_ARRIVAL_MAX_DISTANCE_METERS } from "@/core/waiting";
import { Button } from "@/core/widgets/ui";
import { GlassCard, TaxiArt } from "@/core/widgets/TuberUI";
import { WaitingTimer } from "@/features/waiting/WaitingTimer";
import { driverStatusText, type AvailableOrderView, type DriverOrderView, type DriverStateView } from "@/shared/driver-types";
import { formatDistance, formatDuration, formatMoney, NAVIGATOR_TEXT, type UserProfile } from "@/shared/types";
import { Icon } from "@/core/widgets/icons";

/** Нейтральная подложка вокруг круглых действий. */
const ACCENT_RING = {
  background: "#F2F3F5",
} as const;
const CTA = "!min-h-12 !rounded-2xl !text-base !font-extrabold !text-[#21201F] [&_svg]:!text-[#21201F]";
const SECONDARY =
  "flex min-h-12 w-full items-center justify-center rounded-2xl border border-black/[0.06] bg-[#F2F3F5] text-sm font-semibold text-ink transition active:scale-[0.99] disabled:opacity-50";

/** Тонкое кольцо прогресса с числом внутри. Без progress дуга не рисуется —
 *  нет честных данных о доле прохождения, не подменяем их выдуманным процентом. */
export function TuberRing({
  value,
  unit = "мин",
  progress,
}: {
  value: string | number;
  unit?: string;
  /** Доля прогресса 0..1; если не передана — только нейтральное кольцо. */
  progress?: number;
}) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const clamped = progress === undefined ? null : Math.max(0, Math.min(1, progress));
  return (
    <div className="relative h-24 w-24 shrink-0">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="rgba(33,32,31,0.10)" strokeWidth="3.5" />
        {clamped !== null && clamped > 0 ? (
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="#F2C200"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={`${circumference * clamped} ${circumference}`}
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-black leading-none text-ink">{String(value).padStart(2, "0")}</span>
        <span className="mt-0.5 text-[10px] font-semibold text-muted">{unit}</span>
      </div>
    </div>
  );
}

/** Точка маршрута: подача — жёлтая точка, назначение — нейтральная. */
function PointRow({ mark, label, address, tone = "accent" }: { mark: string; label: string; address: string; tone?: "accent" | "light" }) {
  const accent = tone === "accent";
  return (
    <div className="flex items-start gap-3">
      <span
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-black ${
          accent
            ? "border-2 border-[#F2C200] bg-[#FFDB4D] text-[#21201F]"
            : "border-2 border-[#21201F]/15 bg-white text-[#21201F]"
        }`}
      >
        {mark}
      </span>
      <div className="min-w-0">
        <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">{label}</div>
        <div className="truncate text-sm font-semibold text-ink">{address}</div>
      </div>
    </div>
  );
}

/** Круглая кнопка: ссылка или действие. */
function RoundItem({ glyph, label, href, onClick }: { glyph: ReactNode; label: string; href?: string; onClick?: () => void }) {
  const inner = (
    <>
      <span className="flex h-[58px] w-[58px] items-center justify-center rounded-full text-2xl text-ink" style={ACCENT_RING}>
        {glyph}
      </span>
      <span className="text-center text-[13px] font-medium leading-tight text-muted">{label}</span>
    </>
  );
  const className = "flex w-[76px] flex-col items-center gap-2 text-ink";
  return href ? (
    <a href={href} className={className}>
      {inner}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {inner}
    </button>
  );
}

/** Панель водителя вне линии: автомобиль и главная кнопка выхода на линию. */
export function OfflinePanel({
  vehicle,
  busy,
  onGoOnline,
}: {
  vehicle: DriverStateView["driver"]["vehicle"];
  busy: boolean;
  onGoOnline: () => void;
}) {
  return (
    <GlassCard className="p-5">
      <div className="flex items-center gap-4">
        <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-2xl bg-[#F7F7F8]">
          <TaxiArt view="front" className="absolute inset-0" />
        </div>
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted">Автомобиль</div>
          {vehicle ? (
            <>
              <div className="truncate text-lg font-extrabold text-ink">
                {vehicle.brand} {vehicle.model}
              </div>
              <div className="truncate text-xs text-muted">
                {vehicle.color.toLowerCase()} · {vehicle.plate} · {vehicle.tariffName}
              </div>
            </>
          ) : (
            <div className="text-sm text-muted">Не указан</div>
          )}
        </div>
      </div>
      <p className="mt-4 text-sm text-muted">
        Выйдите на линию, чтобы получать заказы рядом. Нужен доступ к геолокации.
      </p>
      <Button id="driver-go-online" variant="primary" loading={busy} onClick={onGoOnline} className={`mt-4 w-full ${CTA}`}>
        Выйти на линию
      </Button>
    </GlassCard>
  );
}

/** Панель водителя на линии: заказы рядом. */
export function OnlinePanel({
  available,
  selectedId,
  acceptingId,
  busy,
  onSelect,
  onAccept,
  onGoOffline,
}: {
  available: AvailableOrderView[];
  selectedId: string | null;
  acceptingId: string | null;
  busy: boolean;
  onSelect: (id: string | null) => void;
  onAccept: (id: string) => void;
  onGoOffline: () => void;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-extrabold text-ink">Заказы рядом</h2>
        <span className="text-xs text-muted">
          {available.length > 0 ? `${available.length} ${available.length === 1 ? "предложение" : "предложений"}` : "Ожидаем заказы"}
        </span>
      </div>

      {available.length === 0 ? (
        <GlassCard className="px-4 py-6 text-center text-sm text-muted">
          Заказов рядом пока нет. Новые появятся здесь автоматически.
        </GlassCard>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Заказы рядом">
          {available.map((order) => {
            const selected = selectedId === order.id;
            return (
              <li
                key={order.id}
                data-order-id={order.id}
                className={`rounded-[24px] border p-4 transition ${
                  selected ? "border-[#F2C200] bg-white shadow-[0_6px_20px_rgba(20,21,23,0.10)]" : "border-black/[0.06] bg-[#F2F3F5]"
                }`}
              >
                <button type="button" className="flex w-full flex-col gap-2.5 text-left" onClick={() => onSelect(selected ? null : order.id)}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full border border-[#F2C200]/60 bg-[#FFF7D6] px-2.5 py-1 text-[11px] font-bold text-[#21201F]">
                      {order.tariffName}
                    </span>
                    <span className="text-xl font-black text-[#21201F]">{formatMoney(order.price)}</span>
                  </div>
                  <PointRow mark="А" label="Подача" address={order.pickup.address} />
                  <PointRow mark="Б" label="Назначение" address={order.destination.address} tone="light" />
                  <div className="flex flex-wrap gap-x-3 gap-y-1 pl-9 text-xs text-muted">
                    <span>До подачи {formatDistance(order.distanceToPickupMeters)}</span>
                    <span>
                      {formatDistance(order.tripDistanceMeters)} · {formatDuration(order.tripDurationSeconds)}
                    </span>
                  </div>
                </button>

                <Button
                  className={`mt-3 w-full ${CTA}`}
                  variant="primary"
                  loading={acceptingId === order.id}
                  disabled={acceptingId !== null}
                  onClick={() => onAccept(order.id)}
                >
                  Принять заказ
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <button type="button" id="driver-go-offline" disabled={busy} onClick={onGoOffline} className={SECONDARY}>
        Уйти с линии
      </button>
    </section>
  );
}

/** Панель текущего заказа: крупный таймер, кнопки действий ПЕРЕД блоком пассажира. */
export function ActiveOrderPanel({
  order,
  serverNow,
  navigator,
  busy,
  onAction,
  onDecline,
}: {
  order: DriverOrderView;
  serverNow: string | null;
  navigator: UserProfile["navigator"];
  busy: boolean;
  onAction: () => void;
  onDecline: () => void;
}) {
  const target = order.status === "in_progress" ? order.destination : order.pickup;
  const navigatorUrl = buildNavigatorUrl(navigator, target);
  const isRide = order.status === "in_progress";
  const pickupDistance = order.distanceToPickupMeters;
  const passengerIsMax = isMaxPhone(order.passenger.phone);
  const arrivalBlocked = order.nextAction?.action === "arrived" && !order.canArrive;
  const exitingTime = order.passengerExitingAt
    ? new Date(order.passengerExitingAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="pulse-dot inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-[#F2C200]" />
            <h2 className="truncate text-2xl font-black text-ink">{driverStatusText(order.status)}</h2>
          </div>
          <p className="mt-0.5 text-sm text-muted">
            {order.status === "in_progress" ? "Везём пассажира в точку назначения" : "Подъезжайте к точке подачи"}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">Стоимость</div>
          <div className="text-xl font-black text-[#21201F]">{formatMoney(order.price)}</div>
        </div>
      </div>

      <GlassCard className="flex items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          {/* Кольцо без выдуманного процента: на подаче — расстояние до пассажира, в поездке — минуты. */}
          <TuberRing
            value={
              isRide
                ? Math.max(1, Math.round(order.durationSeconds / 60))
                : pickupDistance !== null
                  ? Math.round(pickupDistance)
                  : "—"
            }
            unit={isRide ? "мин" : "м"}
          />
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">{isRide ? "В пути" : "До подачи"}</div>
            <div className="text-base font-extrabold text-ink">
              {isRide
                ? formatDuration(order.durationSeconds)
                : pickupDistance !== null
                  ? formatDistance(pickupDistance)
                  : "Определяем местоположение…"}
            </div>
            <div className="text-xs text-muted">
              {isRide ? formatDistance(order.distanceMeters) : `Поездка ${formatDuration(order.durationSeconds)}`}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {passengerIsMax ? null : (
            <RoundItem glyph={<Icon name="phone" className="h-6 w-6" strokeWidth={2} />} label="Позвонить" href={`tel:${order.passenger.phone}`} />
          )}
          {order.canDecline ? <RoundItem glyph={<Icon name="close" className="h-6 w-6" strokeWidth={2.5} />} label="Отмена" onClick={onDecline} /> : null}
        </div>
      </GlassCard>

      {order.status === "driver_waiting" ? (
        <GlassCard className="flex flex-col gap-3 p-4" data-testid="driver-waiting">
          <div className="flex items-center gap-3">
            <WaitingTimer arrivedAt={order.arrivedAt} serverNow={serverNow} active size="sm" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#21201F]">
                Бесплатное ожидание · 3 мин
              </div>
              <div className="mt-0.5 text-base font-extrabold text-[#21201F]">
                {order.passengerExitingAt ? "Пассажир выходит к автомобилю" : "Ожидаем пассажира"}
              </div>
              {order.passengerExitingAt ? (
                <div
                  className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[#21201F]"
                  data-testid="passenger-exiting-event"
                >
                  <span className="pulse-dot inline-block h-2 w-2 rounded-full bg-[#F2C200]" aria-hidden="true" />
                  «Выхожу» в {exitingTime}
                </div>
              ) : (
                <div className="mt-0.5 text-xs text-[#6B6B6B]">Пассажир ещё не отметил выход</div>
              )}
            </div>
          </div>
          {order.passengerExitingAt ? (
            <div className="rounded-xl border border-[#F2C200]/70 bg-[#FFF7D6] px-3 py-2 text-sm font-bold text-[#21201F]">
              Пассажир выходит к автомобилю — будьте готовы к посадке
            </div>
          ) : null}
        </GlassCard>
      ) : null}

      {/* Кнопки действий — выше блока пассажира, чтобы были видны без прокрутки */}
      {order.nextAction ? (
        <>
          <Button
            id="driver-next-action"
            variant="primary"
            loading={busy}
            disabled={arrivalBlocked}
            onClick={onAction}
            className={`w-full ${CTA}`}
          >
            {order.nextAction.label}
          </Button>
          {order.nextAction.action === "arrived" ? (
            <p
              className={`text-center text-xs font-semibold ${
                arrivalBlocked ? "text-[#21201F]" : "text-[#6B6B6B]"
              }`}
              role={arrivalBlocked ? "status" : undefined}
            >
              {order.distanceToPickupMeters === null
                ? `Определяем ваше местоположение… «Прибыл» доступно в радиусе ${DRIVER_ARRIVAL_MAX_DISTANCE_METERS} м`
                : arrivalBlocked
                  ? `До точки подачи ${formatDistance(order.distanceToPickupMeters)} — «Прибыл» доступно не дальше ${DRIVER_ARRIVAL_MAX_DISTANCE_METERS} м`
                  : `Вы в ${formatDistance(order.distanceToPickupMeters)} от точки подачи — можно отметить прибытие`}
            </p>
          ) : null}
        </>
      ) : null}

      <GlassCard className="flex items-center gap-3 p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#FFDB4D] bg-[#FFF7D6] text-lg font-black text-[#21201F]">
          {order.passenger.name.charAt(0)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">Пассажир</div>
          <div className="truncate font-extrabold text-ink">{order.passenger.name}</div>
        </div>
        {passengerIsMax ? (
          /* Пассажир в MAX: телефон max_<id> не набирается — звонок не показываем. */
          <span
            className="rounded-full border border-black/[0.06] bg-[#F2F3F5] px-3.5 py-2.5 text-sm font-semibold text-[#6B6B6B]"
            title="Пассажир в MAX — звонок недоступен"
          >
            MAX
          </span>
        ) : (
          <a href={`tel:${order.passenger.phone}`} className="rounded-full border border-black/[0.06] bg-[#F2F3F5] px-3.5 py-2.5 text-sm font-semibold text-[#21201F] ">
            {formatPhone(order.passenger.phone)}
          </a>
        )}
      </GlassCard>

      <GlassCard className="flex flex-col gap-3 p-4">
        <PointRow mark="А" label="Подача" address={order.pickup.address} />
        <div className="ml-3 h-4 w-px bg-[#21201F]/10" aria-hidden="true" />
        <PointRow mark="Б" label="Назначение" address={order.destination.address} tone="light" />
      </GlassCard>

      <a
        href={navigatorUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-black/[0.06] bg-[#F2F3F5] px-4 py-3 text-sm font-semibold text-[#21201F] "
      >
        <Icon name="compass" className="h-5 w-5" />
        Открыть в навигаторе: {NAVIGATOR_TEXT[navigator]} ‹
      </a>
    </section>
  );
}
