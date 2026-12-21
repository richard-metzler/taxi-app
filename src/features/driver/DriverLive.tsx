"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { LatLng } from "@/core/geo";
import type { AvailableOrderView, DriverStateView } from "@/shared/driver-types";
import { useDriverDashboard } from "./useDriverDashboard";
import { useDriverLocation } from "./useDriverLocation";

type DriverLiveValue = {
  state: DriverStateView | null;
  available: AvailableOrderView[];
  error: string | null;
  reload: () => Promise<void>;
  /** Передача позиции на линии: включается сама, когда водитель онлайн. */
  tracking: { position: LatLng | null; error: string | null };
};

const DriverLiveContext = createContext<DriverLiveValue | null>(null);

/**
 * Общий слой «живого» водителя для всех экранов (/driver, история, настройки).
 * Опрос заказов и передача позиции живут в layout, а не в главной странице:
 * водитель на линии остаётся на связи при переходах в историю/настройки —
 * сервер не считает его «залипшим» без позиции, а заказы не пропадают из списка.
 */
export function DriverLiveProvider({ children }: { children: ReactNode }) {
  const { state, available, error, reload } = useDriverDashboard();
  const isOnline = state?.driver.isOnline ?? false;
  const tracking = useDriverLocation(isOnline);
  const value: DriverLiveValue = { state, available, error, reload, tracking };
  return <DriverLiveContext.Provider value={value}>{children}</DriverLiveContext.Provider>;
}

/** Данные «живого» водителя из layout. Работает на любом экране водителя. */
export function useDriverLive(): DriverLiveValue {
  const value = useContext(DriverLiveContext);
  if (!value) throw new Error("useDriverLive используется вне DriverLiveProvider");
  return value;
}
