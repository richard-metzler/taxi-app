"use client";

import { useEffect, useRef, useState } from "react";
import { formatMoney, formatDistance, formatDuration } from "@/shared/types";
import { Button } from "@/core/widgets/ui";
import { GlassCard, TaxiArt } from "@/core/widgets/TuberUI";
import { SwipeButton } from "@/core/widgets/SwipeButton";
import { TuberRing } from "@/features/driver/DriverPanels";
import type { AvailableOrderView } from "@/shared/driver-types";
import { Icon } from "@/core/widgets/icons";

const OFFER_SECONDS = 10;

/** Входящий оффер заказа: белая карточка с жёлтым таймером и CTA. */
export function IncomingOrderModal({
  order,
  onAccept,
  onDecline,
  onExpire,
  isAccepting,
}: {
  order: AvailableOrderView;
  onAccept: () => void;
  onDecline: () => void;
  /** Таймер истёк: оффер нужно закрыть и отдать заказ другим водителям. */
  onExpire: () => void;
  isAccepting: boolean;
}) {
  const [secondsLeft, setSecondsLeft] = useState(OFFER_SECONDS);
  const onExpireRef = useRef(onExpire);
  const isAcceptingRef = useRef(isAccepting);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    isAcceptingRef.current = isAccepting;
  }, [isAccepting]);

  useEffect(() => {
    let current = OFFER_SECONDS;
    let expired = false;
    // setState вызывается в микрозадаче, а не синхронно в эффекте.
    void Promise.resolve().then(() => setSecondsLeft(current));
    const timer = setInterval(() => {
      // Пока заказ в работе, отсчёт на паузе: на медленной сети таймер не должен
      // успеть уйти в declineOffer параллельно с ещё летящим accept.
      if (isAcceptingRef.current) return;
      current -= 1;
      setSecondsLeft(Math.max(0, current));
      if (current <= 0) {
        clearInterval(timer);
        if (!expired) {
          expired = true;
          // По истечении таймера оффер закрывается: заказ уходит другим водителям,
          // а пассажир не ждёт SEARCH_TIMEOUT_MS с висящей модалкой.
          void Promise.resolve().then(() => onExpireRef.current());
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [order.id]);

  return (
    <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/40 px-4 backdrop-blur-md">
      <GlassCard className="w-full max-w-sm animate-in fade-in zoom-in-95 overflow-hidden !p-0">
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#21201F]">Предложение поездки</div>
            <h2 className="truncate text-2xl font-black text-ink">Новый заказ</h2>
          </div>
          <div aria-label={`Осталось ${secondsLeft} секунд`}>
            <TuberRing value={secondsLeft} unit="сек" progress={secondsLeft / OFFER_SECONDS} />
          </div>
        </div>

        <div className="h-1 w-full bg-[#F2F3F5]" aria-hidden="true">
          <div
            className="h-full rounded-r-full bg-[#FFDB4D] transition-all duration-1000 ease-linear"
            style={{ width: `${(secondsLeft / OFFER_SECONDS) * 100}%` }}
          />
        </div>

        <div className="flex flex-col gap-4 p-5">
          <div className="flex flex-col gap-3 rounded-[22px] border border-black/[0.06] bg-[#F2F3F5] p-4 ">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[#F2C200] bg-[#FFDB4D] text-[10px] font-black text-[#21201F]">
                А
              </span>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">Подача</div>
                <div className="text-sm font-semibold text-ink">{order.pickup.address}</div>
              </div>
            </div>
            <div className="ml-2.5 h-4 w-px bg-[#21201F]/10" aria-hidden="true" />
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[#21201F]/15 bg-white text-[10px] font-black text-[#21201F]">
                Б
              </span>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">Назначение</div>
                <div className="text-sm font-semibold text-ink">{order.destination.address}</div>
              </div>
            </div>
          </div>

          <div className="flex items-end justify-between gap-3 px-1">
            <div className="text-xs text-muted">
              <div>{formatDistance(order.tripDistanceMeters)} · {formatDuration(order.tripDurationSeconds)}</div>
              <div>{formatDistance(order.distanceToPickupMeters)} до подачи</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">Стоимость</div>
              <div className="text-3xl font-black text-[#21201F]">{formatMoney(order.price)}</div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <Button
              variant="primary"
              loading={isAccepting}
              onClick={onAccept}
              className="!min-h-12 !rounded-2xl !text-base !font-extrabold !text-[#21201F] [&_svg]:!text-[#21201F]"
            >
              Принять
            </Button>
            <SwipeButton onComplete={onAccept} loading={isAccepting} text="Свайп для принятия" />
            <button
              type="button"
              onClick={onDecline}
              disabled={isAccepting}
              className="flex min-h-12 w-full items-center justify-center rounded-2xl border border-black/[0.06] bg-[#F2F3F5] text-base font-semibold text-ink disabled:opacity-50"
            >
              Пропустить
            </button>
          </div>
        </div>
      </GlassCard>
    </div>
  );
}