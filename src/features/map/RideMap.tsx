"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import type { LatLng } from "@/core/geo";
import { getMapProviderConfig, type MapProviderId } from "@/core/map-provider";
import { computeMapInsets, offsetCenterForPoint, type MapInsets } from "./map-camera";
import {
  buildDriverRoutePoints,
  sliceRouteFromPoint,
  type RoutePoint,
} from "./route-geometry";

export type RideMapProps = {
  center: LatLng;
  zoom?: number;
  provider?: MapProviderId;
  pickup?: LatLng | null;
  destination?: LatLng | null;
  driver?: (LatLng & { heading?: number }) | null;
  route?: [number, number][] | null;
  showDriverRoute?: boolean;
  driverRoute?: [number, number][] | null;
  userLocation?: LatLng | null;
  pickupDraggable?: boolean;
  onPickupDragEnd?: (p: LatLng) => void;
  onMapClick?: (p: LatLng) => void;
  /** Увеличивать ли при изменении точек (подгонка границ). */
  fitKey?: string;
  /** Ключ размера открытой области карты (например, после сворачивания панели). */
  layoutKey?: string | boolean;
  /**
   * Ссылка на нижнюю панель заказа. Её фактическое пересечение с картой
   * (с учётом клавиатуры/visualViewport) задаёт нижний inset камеры.
   */
  panelRef?: { readonly current: HTMLElement | null };
  /**
   * Точка, которую нужно держать в центре видимой области над панелью
   * (маркер пассажира на экране заказа). Зум при этом сохраняется.
   */
  focusPoint?: LatLng | null;
  /**
   * Идентификатор цели фокуса. Пока он не меняется (например, водитель едет),
   * обновление координат не сбрасывает ручное управление картой.
   */
  focusKey?: string;
  /**
   * Точка, с которой обрезается маршрут поездки: пройденная часть линии скрывается.
   */
  routeCutAt?: LatLng | null;
  /**
   * Свёрнуто ли нижнее окно заказа. Развёрнутое окно уменьшает карту, чтобы целиком
   * поместился маршрут; свёрнутое — увеличивает (зум выше на уровень).
   */
  collapsed?: boolean;
  /** Внешняя команда центрирования. */
  flyTo?: { point: LatLng; nonce: number } | null;
  className?: string;
};

function sameRoutePoints(a: readonly RoutePoint[], b: readonly RoutePoint[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return false;
  }
  return true;
}

function makeIcon(html: string, size: number): L.DivIcon {
  return L.divIcon({ html, className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}

// Посадка — жёлтая пульсирующая точка с тёмной окантовкой, как в Яндекс Такси.
const pickupIcon = makeIcon(
  `<div class="pulse-dot" style="width:24px;height:24px;border-radius:50%;background:#FFDB4D;border:4px solid #21201F;box-shadow:0 0 0 5px rgba(255,219,77,.3),0 2px 8px rgba(20,21,23,.28)"></div>`,
  24,
);
// Назначение — тёмный квадрат с белой окантовкой.
const destinationIcon = makeIcon(
  `<div style="width:20px;height:20px;border-radius:5px;background:#21201F;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(20,21,23,.3)"></div>`,
  20,
);
// Позиция пользователя — синяя точка с белым ореолом.
const userIcon = makeIcon(
  `<div class="pulse-dot" style="width:16px;height:16px;border-radius:50%;background:#2F7CF6;border:3px solid #FFFFFF;box-shadow:0 0 0 5px rgba(47,124,246,.22),0 2px 6px rgba(20,21,23,.22)"></div>`,
  16,
);

// Машина — вид сверху из /images/car-top.svg (жёлтая, с тёмной окантовкой).
const carIcon = L.icon({
  iconUrl: "/images/car-top.svg",
  iconSize: [44, 44],
  iconAnchor: [22, 22],
  className: "car-marker",
});

/** Поворачиваем изображение машины внутри маркера по курсу, не затрагивая позиционирование Leaflet. */
function applyHeading(marker: L.Marker | null, heading = 0) {
  const img = marker?.getElement()?.querySelector("img");
  if (img) img.style.transform = `rotate(${heading}deg)`;
}

/**
 * Карта поездки. Подложка выбирается навигатором из профиля (`provider`),
 * а светлый вид карты соответствует стилю Яндекс Такси. Обновляются только изменившиеся слои.
 */
export default function RideMap(props: RideMapProps) {
  // Тайлы берём у выбранного в профиле провайдера (по умолчанию Яндекс);
  // карта отображается в светлой теме.
  return <RideMapCanvas {...props} provider={props.provider ?? "yandex"} />;
}

function RideMapCanvas(props: RideMapProps & { provider: MapProviderId }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pickupRef = useRef<L.Marker | null>(null);
  const destRef = useRef<L.Marker | null>(null);
  const driverRef = useRef<L.Marker | null>(null);
  const userRef = useRef<L.Marker | null>(null);
  const routeGlowRef = useRef<L.Polyline | null>(null);
  const routeRef = useRef<L.Polyline | null>(null);
  const driverRouteRef = useRef<L.Polyline | null>(null);
  const appliedRouteRef = useRef<RoutePoint[] | null>(null);
  const appliedDriverRouteRef = useRef<RoutePoint[] | null>(null);
  const callbacksRef = useRef({ onPickupDragEnd: props.onPickupDragEnd, onMapClick: props.onMapClick });
  // Последнее применённое положение камеры: не запускаем повторную анимацию,
  // если цель подгонки/центрирования не изменилась.
  const lastCameraRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);
  const fitTimerRef = useRef<number | null>(null);
  const focusTimerRef = useRef<number | null>(null);
  const flyTimerRef = useRef<number | null>(null);
  // Фактические inset'ы карты: панель заказа + visualViewport (клавиатура).
  const [insets, setInsets] = useState<MapInsets>({ top: 0, bottom: 0 });
  // Пользователь сам двигал/масштабировал карту — не возвращаем камеру на layout-изменения.
  const manualRef = useRef(false);
  // Флаг программного движения камеры: его события не считаем жестом пользователя.
  const programmaticRef = useRef(false);
  // Какие данные уже подгонялись: смена только высоты панели не должна сбрасывать manualRef.
  const lastFitDataKeyRef = useRef<string | null>(null);
  const lastFocusPointKeyRef = useRef<string | null>(null);
  const lastFocusTargetKeyRef = useRef<string | null>(null);
  // Явная команда центрирования (кнопка «моё местоположение», первая геолокация).
  const flyToHandledRef = useRef<number | null>(null);
  const flyToIntentRef = useRef<{
    nonce: number;
    dataKey: string;
    appliedInsetsKey: string | null;
  } | null>(null);

  // Актуальные колбэки для обработчиков Leaflet храним в ref, но обновляем его
  // вне рендера — во избежание чтения/записи ref во время рендера.
  useEffect(() => {
    callbacksRef.current = { onPickupDragEnd: props.onPickupDragEnd, onMapClick: props.onMapClick };
  }, [props.onPickupDragEnd, props.onMapClick]);

  const providerConfig = getMapProviderConfig(props.provider);

  const focusLat = props.focusPoint?.latitude ?? null;
  const focusLng = props.focusPoint?.longitude ?? null;
  const focusPointKey = focusLat !== null && focusLng !== null ? `${focusLat},${focusLng}` : null;
  const focusTargetKey =
    focusLat !== null && focusLng !== null ? props.focusKey ?? focusPointKey : null;

  const routeCutLat = props.routeCutAt?.latitude ?? null;
  const routeCutLng = props.routeCutAt?.longitude ?? null;
  // Обычный маршрут (в т.ч. маршрут поездки): на экране активной поездки его
  // пройденная часть обрезается по позиции водителя, остальные экраны не меняются.
  const visibleRoute = useMemo<RoutePoint[] | null>(() => {
    if (!props.route || props.route.length < 2) return null;
    if (routeCutLat === null || routeCutLng === null) return props.route;
    const remaining = sliceRouteFromPoint(props.route, {
      latitude: routeCutLat,
      longitude: routeCutLng,
    });
    return remaining.length > 1 ? remaining : null;
  }, [props.route, routeCutLat, routeCutLng]);

  const driverLat = props.driver?.latitude ?? null;
  const driverLng = props.driver?.longitude ?? null;
  const pickupLat = props.pickup?.latitude ?? null;
  const pickupLng = props.pickup?.longitude ?? null;
  // Пунктир водителя: дорожный маршрут от текущей позиции до пассажира,
  // а при отсутствии/ошибке построения — прямая линия как временный fallback.
  const driverRoutePoints = useMemo<RoutePoint[] | null>(() => {
    if (!props.showDriverRoute || driverLat === null || driverLng === null || pickupLat === null || pickupLng === null) {
      return null;
    }
    const points = buildDriverRoutePoints(
      { latitude: driverLat, longitude: driverLng },
      { latitude: pickupLat, longitude: pickupLng },
      props.driverRoute,
    );
    return points.length > 1 ? points : null;
  }, [props.showDriverRoute, driverLat, driverLng, pickupLat, pickupLng, props.driverRoute]);

  // Ключ геометрии для автоподгонки: отличает новую подгонку от изменения высоты панели.
  // Живые позиции (driver/userLocation) сюда не входят — они не должны сбрасывать
  // ручное управление картой и перебивать явное центрирование.
  const fitDataKey = useMemo(() => {
    const route = props.route;
    const routeEdge =
      route && route.length > 0
        ? [route.length, route[0], route[route.length - 1]]
        : null;
    return JSON.stringify([
      props.fitKey ?? "",
      routeEdge,
      props.pickup ? [props.pickup.latitude, props.pickup.longitude] : null,
      props.destination ? [props.destination.latitude, props.destination.longitude] : null,
    ]);
  }, [props.fitKey, props.route, props.pickup, props.destination]);

  const runProgrammatic = useCallback((action: () => void) => {
    programmaticRef.current = true;
    try {
      action();
    } finally {
      // Стартовые события Leaflet (movestart/zoomstart) летят синхронно внутри flyTo;
      // отпускаем флаг на следующем тике, чтобы не перехватывать уже жест пользователя.
      window.setTimeout(() => {
        programmaticRef.current = false;
      }, 0);
    }
  }, []);

  // Инициализация карты с проекцией и тайлами выбранного провайдера
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const crs = providerConfig.crs === "EPSG3395" ? L.CRS.EPSG3395 : L.CRS.EPSG3857;
    const map = L.map(containerRef.current, {
      crs,
      center: [props.center.latitude, props.center.longitude],
      zoom: props.zoom ?? 14,
      zoomControl: false,
      attributionControl: true,
    });
    const tileOptions: L.TileLayerOptions = {
      maxZoom: providerConfig.maxZoom,
      attribution: providerConfig.attribution,
    };
    if (providerConfig.subdomains) tileOptions.subdomains = providerConfig.subdomains;
    L.tileLayer(providerConfig.tileUrl, tileOptions).addTo(map);
    map.on("click", (e: L.LeafletMouseEvent) => {
      callbacksRef.current.onMapClick?.({ latitude: e.latlng.lat, longitude: e.latlng.lng });
    });
    // Пользователь двигает/масштабирует карту (drag, wheel, pinch, клавиатура).
    // События старта наших программных анимаций игнорируем через programmaticRef.
    const handleManualMove = () => {
      if (programmaticRef.current) return;
      manualRef.current = true;
      flyToIntentRef.current = null;
      lastCameraRef.current = null;
      if (fitTimerRef.current !== null) {
        window.clearTimeout(fitTimerRef.current);
        fitTimerRef.current = null;
      }
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
      if (flyTimerRef.current !== null) {
        window.clearTimeout(flyTimerRef.current);
        flyTimerRef.current = null;
      }
    };
    map.on("dragstart", handleManualMove);
    map.on("zoomstart", handleManualMove);
    map.on("movestart", handleManualMove);
    mapRef.current = map;
    const initTimer = setTimeout(() => {
      if (mapRef.current === map) map.invalidateSize();
    }, 50);
    return () => {
      clearTimeout(initTimer);
      map.off("dragstart", handleManualMove);
      map.off("zoomstart", handleManualMove);
      map.off("movestart", handleManualMove);
      map.remove();
      mapRef.current = null;
      pickupRef.current = null;
      destRef.current = null;
      driverRef.current = null;
      userRef.current = null;
      routeGlowRef.current = null;
      routeRef.current = null;
      driverRouteRef.current = null;
      appliedRouteRef.current = null;
      appliedDriverRouteRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Маркер отправления
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!props.pickup) {
      pickupRef.current?.remove();
      pickupRef.current = null;
      return;
    }
    const ll: L.LatLngExpression = [props.pickup.latitude, props.pickup.longitude];
    if (!pickupRef.current) {
      const m = L.marker(ll, { icon: pickupIcon, draggable: !!props.pickupDraggable, zIndexOffset: 500 }).addTo(map);
      m.on("dragend", () => {
        const p = m.getLatLng();
        callbacksRef.current.onPickupDragEnd?.({ latitude: p.lat, longitude: p.lng });
      });
      pickupRef.current = m;
    } else {
      pickupRef.current.setLatLng(ll);
      if (props.pickupDraggable) pickupRef.current.dragging?.enable();
      else pickupRef.current.dragging?.disable();
    }
  }, [props.pickup, props.pickupDraggable]);

  // Маркер назначения
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!props.destination) {
      destRef.current?.remove();
      destRef.current = null;
      return;
    }
    const ll: L.LatLngExpression = [props.destination.latitude, props.destination.longitude];
    if (!destRef.current) destRef.current = L.marker(ll, { icon: destinationIcon, zIndexOffset: 400 }).addTo(map);
    else destRef.current.setLatLng(ll);
  }, [props.destination]);

  // Позиция пользователя
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!props.userLocation) {
      userRef.current?.remove();
      userRef.current = null;
      return;
    }
    const ll: L.LatLngExpression = [props.userLocation.latitude, props.userLocation.longitude];
    if (!userRef.current) userRef.current = L.marker(ll, { icon: userIcon, interactive: false }).addTo(map);
    else userRef.current.setLatLng(ll);
  }, [props.userLocation]);

  // Маркер водителя — обновляется точечно
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!props.driver) {
      driverRef.current?.remove();
      driverRef.current = null;
      return;
    }
    const ll: L.LatLngExpression = [props.driver.latitude, props.driver.longitude];
    if (!driverRef.current) {
      driverRef.current = L.marker(ll, { icon: carIcon, zIndexOffset: 1000 }).addTo(map);
    } else {
      driverRef.current.setLatLng(ll);
      driverRef.current.setIcon(carIcon);
    }
    applyHeading(driverRef.current, props.driver.heading);
  }, [props.driver]);

  // Маршрут: два слоя — широкое синее свечение и синяя линия поверх него.
  // Слои переиспользуются и обновляются точечно, без удаления/дублей на каждом шаге.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!visibleRoute) {
      routeGlowRef.current?.remove();
      routeRef.current?.remove();
      routeGlowRef.current = null;
      routeRef.current = null;
      appliedRouteRef.current = null;
      return;
    }
    // Опрос заказа присылает новую ссылку на ту же геометрию — не перерисовываем линию.
    if (routeGlowRef.current && routeRef.current && appliedRouteRef.current && sameRoutePoints(appliedRouteRef.current, visibleRoute)) {
      return;
    }
    appliedRouteRef.current = visibleRoute;
    if (!routeGlowRef.current || !routeRef.current) {
      routeGlowRef.current?.remove();
      routeRef.current?.remove();
      routeGlowRef.current = L.polyline(visibleRoute, {
        color: "#2F7CF6",
        weight: 11,
        opacity: 0.22,
        lineCap: "round",
        lineJoin: "round",
        className: "route-glow",
      }).addTo(map);
      routeRef.current = L.polyline(visibleRoute, {
        color: "#2F7CF6",
        weight: 5,
        opacity: 1,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(map);
    } else {
      routeGlowRef.current.setLatLngs(visibleRoute);
      routeRef.current.setLatLngs(visibleRoute);
    }
  }, [visibleRoute]);

  // Фактические inset'ы карты: измеряем пересечение карты с панелью заказа и
  // visualViewport (клавиатура, поворот, safe area). Пересчитываем при любом
  // изменении геометрии, не полагаясь на магические константы высоты панели.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let frame: number | null = null;
    const measure = () => {
      const rect = container.getBoundingClientRect();
      const panelEl = props.panelRef?.current ?? null;
      let panelRect: { top: number; bottom: number } | null = null;
      if (panelEl && panelEl.getClientRects().length > 0) {
        const pr = panelEl.getBoundingClientRect();
        if (pr.width > 0 && pr.height > 0) {
          panelRect = { top: pr.top, bottom: pr.bottom };
        }
      }
      const vv = window.visualViewport;
      const viewport = vv ? { offsetTop: vv.offsetTop, height: vv.height } : null;
      const next = computeMapInsets({ top: rect.top, bottom: rect.bottom }, panelRect, viewport);
      setInsets((prev) =>
        Math.abs(prev.top - next.top) < 0.5 && Math.abs(prev.bottom - next.bottom) < 0.5
          ? prev
          : next,
      );
      const map = mapRef.current;
      if (map) {
        const size = map.getSize();
        if (Math.abs(size.x - rect.width) > 0.5 || Math.abs(size.y - rect.height) > 0.5) {
          runProgrammatic(() => map.invalidateSize({ animate: false, pan: false }));
        }
      }
    };
    const schedule = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        measure();
      });
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    observer?.observe(container);
    const panelEl = props.panelRef?.current ?? null;
    if (panelEl) observer?.observe(panelEl);
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    window.addEventListener("scroll", schedule, { passive: true });
    const vv = window.visualViewport;
    vv?.addEventListener("resize", schedule);
    vv?.addEventListener("scroll", schedule);
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      window.removeEventListener("scroll", schedule);
      vv?.removeEventListener("resize", schedule);
      vv?.removeEventListener("scroll", schedule);
    };
  }, [props.panelRef, runProgrammatic]);

  // Подгонка границ и зума (автозум): маршрут и точки вписываются в свободную область
  // карты между шапкой и нижним окном заказа. Развёрнутое окно оставляет узкую полосу —
  // карта «уменьшается», чтобы маршрут был виден целиком; свёрнутое окно освобождает
  // больше места — карта плавно увеличивается.
  useEffect(() => {
    if (fitTimerRef.current !== null) {
      window.clearTimeout(fitTimerRef.current);
      fitTimerRef.current = null;
    }
    // На экране заказа камерой управляет focusPoint (маркер пассажира над панелью),
    // автоподгонка маршрута там не должна перебивать это центрирование.
    if (focusPointKey) {
      lastFitDataKeyRef.current = null;
      return;
    }
    const dataChanged = lastFitDataKeyRef.current !== fitDataKey;
    if (dataChanged) {
      lastFitDataKeyRef.current = fitDataKey;
      manualRef.current = false;
      lastCameraRef.current = null;
      flyToIntentRef.current = null;
    } else if (manualRef.current) {
      // Пользователь сам сдвинул карту: изменение высоты панели/инсетов не возвращает камеру.
      return;
    }
    // Действующая явная команда центрирования (геолокация/кнопка) приоритетнее автозума.
    const intent = flyToIntentRef.current;
    if (intent && intent.dataKey === fitDataKey) return;

    // Высота окна при сворачивании приходит порциями от ResizeObserver — дожидаемся
    // итогового размера, чтобы не дёргать карту промежуточными подгонками.
    fitTimerRef.current = window.setTimeout(() => {
      fitTimerRef.current = null;
      const map = mapRef.current;
      if (!map) return;
      if (manualRef.current) return;
      const currentIntent = flyToIntentRef.current;
      if (currentIntent && currentIntent.dataKey === fitDataKey) return;
      const size = map.getSize();
      if (size.x < 40 || size.y < 40) return;
      const pts: L.LatLngExpression[] = [];
      if (props.route && props.route.length > 1) {
        for (const [lat, lng] of props.route) pts.push([lat, lng]);
      }
      if (props.pickup) pts.push([props.pickup.latitude, props.pickup.longitude]);
      if (props.destination) pts.push([props.destination.latitude, props.destination.longitude]);
      if (props.driver) pts.push([props.driver.latitude, props.driver.longitude]);
      const collapsed = props.collapsed ?? false;

      const applyFit = (center: L.LatLng, targetZoom: number) => {
        const last = lastCameraRef.current;
        if (
          last &&
          last.zoom === targetZoom &&
          Math.abs(last.lat - center.lat) < 1e-7 &&
          Math.abs(last.lng - center.lng) < 1e-7
        ) {
          return;
        }
        lastCameraRef.current = { lat: center.lat, lng: center.lng, zoom: targetZoom };
        // Плавный автозум при появлении маршрута и при сворачивании/разворачивании окна.
        runProgrammatic(() => {
          map.flyTo([center.lat, center.lng], targetZoom, { duration: 0.45, easeLinearity: 0.25 });
        });
      };

      // До ввода адресов центрируемся на местоположении пользователя — иначе
      // сворачивание окна вообще не меняло бы карту.
      if (pts.length === 0 && props.userLocation) {
        pts.push([props.userLocation.latitude, props.userLocation.longitude]);
      }
      // Автозум работает и без единой точки: свёрнутое окно — ближе, развёрнутое — дальше.
      if (pts.length === 0) {
        applyFit(map.getCenter(), collapsed ? 16 : 15);
        return;
      }

      // Одна точка (например, маркер пассажира/пользователя): ставим её точно в центр
      // видимой области над панелью на том же зуме, сохраняя анимацию автозума.
      if (pts.length === 1) {
        const targetZoom = collapsed ? 16 : 15;
        const pointPx = map.project(L.latLng(pts[0]), targetZoom);
        const centerPx = offsetCenterForPoint({ x: pointPx.x, y: pointPx.y }, insets);
        applyFit(map.unproject([centerPx.x, centerPx.y], targetZoom), targetZoom);
        return;
      }

      const bounds = L.latLngBounds(pts);
      const topInset = insets.top + 130; // шапка + плашки над картой
      const horizontal = 36;
      // Окно не должно съедать карту целиком: под маршрут всегда остаётся полоса,
      // иначе на узких экранах подгонка зума просто не запускалась.
      const minVisibleH = 110;
      const bottomInset = Math.min(insets.bottom, Math.max(0, size.y - topInset - minVisibleH));
      const visibleW = Math.max(80, size.x - horizontal * 2);
      const visibleH = Math.max(60, size.y - topInset - bottomInset);

      // Развёрнутое окно ограничивает зум сильнее (маршрут целиком в узкой полосе),
      // свёрнутое разрешает подойти ближе — карта всегда увеличивается, а маршрут
      // при этом остаётся в кадре.
      const maxZoom = collapsed ? 17 : 16;
      let targetZoom = collapsed ? 16 : 15;
      const zoom = map.getBoundsZoom(bounds, false, L.point(0, 0));
      const sw = map.project(bounds.getSouthWest(), zoom);
      const ne = map.project(bounds.getNorthEast(), zoom);
      const spanX = Math.max(1, Math.abs(ne.x - sw.x));
      const spanY = Math.max(1, Math.abs(ne.y - sw.y));
      const fitZoom = Math.min(
        zoom,
        zoom + Math.log2(visibleW / spanX),
        zoom + Math.log2(visibleH / spanY),
        maxZoom,
      );
      targetZoom = Math.max(0, fitZoom);

      // Центр bounds смещаем вверх от панели, чтобы маршрут оказался в свободной области.
      const centerPx = map.project(bounds.getCenter(), targetZoom);
      const shifted = offsetCenterForPoint(
        { x: centerPx.x, y: centerPx.y },
        { top: topInset, bottom: bottomInset },
      );
      applyFit(map.unproject([shifted.x, shifted.y], targetZoom), targetZoom);
    }, 120);
    return () => {
      if (fitTimerRef.current !== null) {
        window.clearTimeout(fitTimerRef.current);
        fitTimerRef.current = null;
      }
    };
  }, [
    fitDataKey,
    focusPointKey,
    insets,
    props.collapsed,
    props.route,
    props.pickup,
    props.destination,
    props.driver,
    props.userLocation,
    runProgrammatic,
  ]);

  // Центрирование одной точки (маркер пассажира на экране заказа) в видимой области
  // над панелью. Зум сохраняется; при ручном сдвиге карты layout-изменения не трогают камеру.
  useEffect(() => {
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
    if (focusLat === null || focusLng === null) {
      lastFocusPointKeyRef.current = null;
      lastFocusTargetKeyRef.current = null;
      return;
    }
    // При смене цели (пассажир → водитель) возвращаем автоцентрирование.
    // Движение той же цели (обновление координат водителя) ручное управление не сбрасывает.
    const targetChanged = lastFocusTargetKeyRef.current !== focusTargetKey;
    if (targetChanged) {
      lastFocusTargetKeyRef.current = focusTargetKey;
      manualRef.current = false;
      lastCameraRef.current = null;
      flyToIntentRef.current = null;
      if (fitTimerRef.current !== null) {
        window.clearTimeout(fitTimerRef.current);
        fitTimerRef.current = null;
      }
    } else if (manualRef.current) {
      return;
    }
    lastFocusPointKeyRef.current = focusPointKey;
    focusTimerRef.current = window.setTimeout(() => {
      focusTimerRef.current = null;
      const map = mapRef.current;
      if (!map) return;
      if (manualRef.current) return;
      const size = map.getSize();
      if (size.x < 40 || size.y < 40) return;
      const zoom = map.getZoom();
      const pointPx = map.project([focusLat, focusLng], zoom);
      const centerPx = offsetCenterForPoint({ x: pointPx.x, y: pointPx.y }, insets);
      const center = map.unproject([centerPx.x, centerPx.y], zoom);
      const last = lastCameraRef.current;
      if (
        last &&
        last.zoom === zoom &&
        Math.abs(last.lat - center.lat) < 1e-7 &&
        Math.abs(last.lng - center.lng) < 1e-7
      ) {
        return;
      }
      lastCameraRef.current = { lat: center.lat, lng: center.lng, zoom };
      runProgrammatic(() => {
        map.flyTo([center.lat, center.lng], zoom, { duration: 0.45, easeLinearity: 0.25 });
      });
    }, 120);
    return () => {
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
    };
  }, [focusPointKey, focusTargetKey, focusLat, focusLng, insets, runProgrammatic]);

  // Внешняя команда центрирования (первая геолокация, «моё местоположение»/«я здесь»):
  // точка ставится в центр видимой области через штатные padding'и Leaflet.
  useEffect(() => {
    const fly = props.flyTo;
    if (flyTimerRef.current !== null) {
      window.clearTimeout(flyTimerRef.current);
      flyTimerRef.current = null;
    }
    if (!fly) return;
    const isNew = flyToHandledRef.current !== fly.nonce;
    if (isNew) {
      flyToHandledRef.current = fly.nonce;
      manualRef.current = false;
      lastCameraRef.current = null;
      flyToIntentRef.current = { nonce: fly.nonce, dataKey: fitDataKey, appliedInsetsKey: null };
      if (fitTimerRef.current !== null) {
        window.clearTimeout(fitTimerRef.current);
        fitTimerRef.current = null;
      }
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
    }
    const intent = flyToIntentRef.current;
    if (!intent || intent.nonce !== fly.nonce) return;
    if (intent.dataKey !== fitDataKey) {
      flyToIntentRef.current = null;
      return;
    }
    if (manualRef.current) {
      flyToIntentRef.current = null;
      return;
    }
    const insetsKey = `${insets.top}:${insets.bottom}`;
    if (intent.appliedInsetsKey === insetsKey) return;
    const point = fly.point;
    flyTimerRef.current = window.setTimeout(() => {
      flyTimerRef.current = null;
      const currentIntent = flyToIntentRef.current;
      if (!currentIntent || currentIntent.nonce !== fly.nonce) return;
      if (currentIntent.dataKey !== fitDataKey) return;
      if (manualRef.current) return;
      const map = mapRef.current;
      if (!map) return;
      currentIntent.appliedInsetsKey = insetsKey;
      const p: L.LatLngExpression = [point.latitude, point.longitude];
      runProgrammatic(() => {
        map.flyToBounds(L.latLngBounds([p, p]), {
          paddingTopLeft: [0, insets.top],
          paddingBottomRight: [0, insets.bottom],
          maxZoom: 16,
          duration: 0.6,
        });
      });
    }, 120);
    return () => {
      if (flyTimerRef.current !== null) {
        window.clearTimeout(flyTimerRef.current);
        flyTimerRef.current = null;
      }
    };
  }, [props.flyTo, fitDataKey, insets, runProgrammatic]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const timer = setTimeout(() => map.invalidateSize(), 180);
    return () => clearTimeout(timer);
  }, [props.layoutKey]);


  // Синий пунктир маршрута водителя до пассажира: дорожный маршрут обрезается
  // по позиции водителя и обновляется в существующем слое; при ошибке — прямая.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!driverRoutePoints) {
      driverRouteRef.current?.remove();
      driverRouteRef.current = null;
      appliedDriverRouteRef.current = null;
      return;
    }
    if (
      driverRouteRef.current &&
      appliedDriverRouteRef.current &&
      sameRoutePoints(appliedDriverRouteRef.current, driverRoutePoints)
    ) {
      return;
    }
    appliedDriverRouteRef.current = driverRoutePoints;
    if (!driverRouteRef.current) {
      driverRouteRef.current = L.polyline(driverRoutePoints, {
        color: "#2F7CF6",
        weight: 4,
        opacity: 0.85,
        dashArray: "8, 8",
      }).addTo(map);
    } else {
      driverRouteRef.current.setLatLngs(driverRoutePoints);
    }
  }, [driverRoutePoints]);

  return (
    <div
      ref={containerRef}
      data-map-provider={providerConfig.id}
      className={`dark-map ${props.className ?? "h-full w-full"}`}
    />
  );
}
