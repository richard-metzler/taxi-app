/**
 * Геометрия камеры Leaflet: отступы карты под панель заказа и смещение
 * центра видимой области. Модуль не зависит от DOM и Leaflet — только числа,
 * поэтому его можно покрывать обычными node-тестами.
 */

export type MapPointPx = { x: number; y: number };
export type MapInsets = { top: number; bottom: number };

export type MapRectLike = {
  top: number;
  bottom: number;
};

export type VisualViewportLike = {
  offsetTop: number;
  height: number;
};

/** Ограничивает inset размерами карты: панель не может сдвинуть камеру за пределы экрана. */
export function clampInset(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  const limit = Number.isFinite(max) ? Math.max(0, max) : 0;
  return Math.max(0, Math.min(value, limit));
}

/**
 * Фактические вертикальные inset'ы карты в пикселях её контейнера:
 * - top — верхняя видимая граница (visualViewport, если страница сдвинута клавиатурой);
 * - bottom — перекрытие снизу панелью заказа и/или появившейся клавиатурой.
 *
 * Координаты прямоугольников — клиентские (как у getBoundingClientRect).
 */
export function computeMapInsets(
  mapRect: MapRectLike,
  panelRect?: MapRectLike | null,
  visualViewport?: VisualViewportLike | null,
): MapInsets {
  const mapTop = Number.isFinite(mapRect.top) ? mapRect.top : 0;
  const mapBottom = Number.isFinite(mapRect.bottom) ? mapRect.bottom : mapTop;
  const mapHeight = Math.max(0, mapBottom - mapTop);
  if (mapHeight <= 0) return { top: 0, bottom: 0 };

  const hasViewport =
    !!visualViewport &&
    Number.isFinite(visualViewport.offsetTop) &&
    Number.isFinite(visualViewport.height);
  const viewportTop = hasViewport ? visualViewport.offsetTop : mapTop;
  const viewportBottom = hasViewport ? visualViewport.offsetTop + visualViewport.height : mapBottom;

  const visibleTop = Math.max(mapTop, viewportTop);
  const visibleBottom = Math.min(mapBottom, viewportBottom);
  const top = clampInset(visibleTop - mapTop, mapHeight);

  const panelTop = panelRect && Number.isFinite(panelRect.top) ? panelRect.top : null;
  const freeAreaBottom = panelTop !== null ? Math.min(visibleBottom, panelTop) : visibleBottom;
  const bottom = clampInset(mapBottom - freeAreaBottom, Math.max(0, mapHeight - top));

  return { top, bottom };
}

/**
 * Смещение центра камеры относительно точки (в пикселях проекции Leaflet).
 * Ось Y направлена вниз, поэтому при нижней панели камера сдвигается южнее
 * точки на половину высоты панели — точка оказывается в центре области над ней.
 */
export function cameraCenterOffset(insets: MapInsets): MapPointPx {
  const top = Number.isFinite(insets.top) ? insets.top : 0;
  const bottom = Number.isFinite(insets.bottom) ? insets.bottom : 0;
  return { x: 0, y: (bottom - top) / 2 };
}

/**
 * Координаты центра камеры на том же зуме, при которых точка окажется
 * в геометрическом центре видимой области карты над панелью.
 */
export function offsetCenterForPoint(point: MapPointPx, insets: MapInsets): MapPointPx {
  const offset = cameraCenterOffset(insets);
  return { x: point.x + offset.x, y: point.y + offset.y };
}

/** Высота видимой части карты между верхним и нижним inset'ами. */
export function visibleMapHeight(mapHeight: number, insets: MapInsets): number {
  const height = Number.isFinite(mapHeight) ? Math.max(0, mapHeight) : 0;
  const top = Number.isFinite(insets.top) ? insets.top : 0;
  const bottom = Number.isFinite(insets.bottom) ? insets.bottom : 0;
  return Math.max(0, height - top - bottom);
}
