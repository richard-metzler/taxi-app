"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, ApiError } from "@/shared/api";
import type { LatLng } from "@/core/geo";
import type { AvailableOrderView, DriverStateView } from "@/shared/driver-types";
import { ConfirmModal } from "@/core/widgets/ConfirmModal";
import { IncomingOrderModal } from "./IncomingOrderModal";
import { useDriverDashboard } from "./useDriverDashboard";
import { useDriverLocation } from "./useDriverLocation";

type DriverLiveValue = {
  state: DriverStateView | null;
  /** Заказы рядом без локально отклонённых — это показывает список. */
  available: AvailableOrderView[];
  filteredAvailable: AvailableOrderView[];
  error: string | null;
  /** Ошибки действий с оффером (приём/отказ): их видят все экраны водителя. */
  actionError: string | null;
  reload: () => Promise<void>;
  /** Передача позиции на линии: включается сама, когда водитель онлайн. */
  tracking: { position: LatLng | null; error: string | null };
  acceptingId: string | null;
  accept: (orderId: string) => Promise<void>;
  /** Открыть подтверждение отказа — для текущего заказа и для входящего оффера. */
  openDecline: (orderId: string) => void;
};

const DriverLiveContext = createContext<DriverLiveValue | null>(null);

/**
 * Общий слой «живого» водителя для всех экранов (/driver, история, настройки).
 * Опрос заказов, передача позиции и логика входящего оффера живут в layout,
 * а не в главной странице: водитель на линии остаётся на связи при переходах
 * в историю/настройки — позиция обновляется, а предложение поездки видно
 * и можно принять или отклонить, пока не истёк 10-секундный таймер.
 */
export function DriverLiveProvider({ children }: { children: ReactNode }) {
  const { state, available, error, reload } = useDriverDashboard();
  const isOnline = state?.driver.isOnline ?? false;
  const tracking = useDriverLocation(isOnline);

  const [declinedIds, setDeclinedIds] = useState<Set<string>>(() => new Set());
  const [incomingOrder, setIncomingOrder] = useState<AvailableOrderView | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [declineModalOpen, setDeclineModalOpen] = useState(false);
  const [declineTargetId, setDeclineTargetId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const currentOrder = state?.currentOrder ?? null;
  const filteredAvailable = useMemo(
    () => available.filter((order) => !declinedIds.has(order.id)),
    [available, declinedIds],
  );

  const fail = useCallback((cause: unknown, fallback: string) => {
    setActionError(cause instanceof ApiError ? cause.message : fallback);
  }, []);

  // Логика входящего заказа: модалка показывается для ближайшего не отклонённого
  // заказа, пока водитель свободен, и закрывается, если заказ исчез из списка.
  useEffect(() => {
    void Promise.resolve().then(() => {
      if (filteredAvailable.length > 0 && !currentOrder && !incomingOrder) {
        setIncomingOrder(filteredAvailable[0]);
      }
      if (incomingOrder && !filteredAvailable.find((order) => order.id === incomingOrder.id)) {
        setIncomingOrder(null);
      }
    });
  }, [filteredAvailable, currentOrder, incomingOrder]);

  const accept = useCallback(
    async (orderId: string) => {
      setAcceptingId(orderId);
      setActionError(null);
      try {
        await api.driver.accept(orderId);
        setIncomingOrder(null);
      } catch (cause) {
        fail(cause, "Не удалось принять заказ");
      } finally {
        setAcceptingId(null);
        await reload();
      }
    },
    [reload, fail],
  );

  // Таймер оффера истёк: закрываем модалку и фиксируем отказ на сервере,
  // чтобы заказ сразу ушёл другим водителям, а не висел до таймаута поиска.
  const expireOffer = (orderId: string) => {
    setIncomingOrder((current) => (current?.id === orderId ? null : current));
    setDeclinedIds((current) => new Set(current).add(orderId));
    void api.driver
      .declineOffer(orderId)
      .catch((cause: unknown) => {
        // Отказ не дошёл: на сервере заказ остаётся в поиске — возвращаем его
        // в список (модалка покажется заново), иначе он «завис» до перезагрузки.
        setDeclinedIds((current) => {
          const next = new Set(current);
          next.delete(orderId);
          return next;
        });
        fail(cause, "Не удалось отклонить заказ — он вернётся в список");
      })
      .finally(() => void reload());
  };

  const openDecline = useCallback((orderId: string) => {
    setDeclineTargetId(orderId);
    setIncomingOrder((current) => (current?.id === orderId ? null : current));
    setDeclineModalOpen(true);
  }, []);

  const confirmDecline = async () => {
    const target = declineTargetId;
    if (target) {
      try {
        // Текущий заказ (уже принятый) — стандартный API отказа.
        // Оффер ещё не принят — отдельный API, который записывает отказ в БД
        // и убирает заказ из списка даже после перезагрузки.
        if (target === currentOrder?.id) {
          await api.driver.action(target, "decline");
        } else {
          await api.driver.declineOffer(target);
        }
        setDeclinedIds((current) => new Set(current).add(target));
        setIncomingOrder(null);
        await reload();
      } catch (cause) {
        // Ошибка не должна теряться: заказ останется в списке, водитель увидит причину.
        fail(cause, "Не удалось отклонить заказ");
      }
    }
    setDeclineModalOpen(false);
    setDeclineTargetId(null);
  };

  const value = useMemo<DriverLiveValue>(
    () => ({
      state,
      available,
      filteredAvailable,
      error,
      actionError,
      reload,
      tracking,
      acceptingId,
      accept,
      openDecline,
    }),
    [state, available, filteredAvailable, error, actionError, reload, tracking, acceptingId, accept, openDecline],
  );

  return (
    <DriverLiveContext.Provider value={value}>
      {children}

      {/* Входящий заказ (модалка): виден на любом экране водителя, пока идёт поиск. */}
      {incomingOrder ? (
        <IncomingOrderModal
          order={incomingOrder}
          isAccepting={acceptingId === incomingOrder.id}
          onAccept={() => void accept(incomingOrder.id)}
          onDecline={() => openDecline(incomingOrder.id)}
          onExpire={() => expireOffer(incomingOrder.id)}
        />
      ) : null}

      {/* Модалка подтверждения отказа */}
      <ConfirmModal
        isOpen={declineModalOpen}
        title="Отменить заказ?"
        message="Вы уверены, что хотите отказаться от этого заказа?"
        confirmText="Да, отказаться"
        cancelText="Нет"
        isDestructive={true}
        onConfirm={() => void confirmDecline()}
        onCancel={() => {
          setDeclineModalOpen(false);
          setDeclineTargetId(null);
        }}
      />
    </DriverLiveContext.Provider>
  );
}

/** Данные «живого» водителя из layout. Работает на любом экране водителя. */
export function useDriverLive(): DriverLiveValue {
  const value = useContext(DriverLiveContext);
  if (!value) throw new Error("useDriverLive используется вне DriverLiveProvider");
  return value;
}
