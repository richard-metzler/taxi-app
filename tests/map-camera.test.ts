import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cameraCenterOffset,
  clampInset,
  computeMapInsets,
  offsetCenterForPoint,
  visibleMapHeight,
} from "../src/features/map/map-camera.ts";

test("кламп inset не выходит за границы карты и игнорирует NaN", () => {
  assert.equal(clampInset(-10, 500), 0);
  assert.equal(clampInset(200, 500), 200);
  assert.equal(clampInset(900, 500), 500);
  assert.equal(clampInset(Number.NaN, 500), 0);
  assert.equal(clampInset(100, -50), 0);
  assert.equal(clampInset(100, Number.NaN), 0);
});

test("без панели и клавиатуры inset'ы нулевые", () => {
  assert.deepEqual(
    computeMapInsets({ top: 0, bottom: 800 }, null, null),
    { top: 0, bottom: 0 },
  );
});

test("панель задаёт нижний inset по фактическому перекрытию карты", () => {
  const insets = computeMapInsets(
    { top: 0, bottom: 800 },
    { top: 520, bottom: 850 },
    null,
  );
  assert.deepEqual(insets, { top: 0, bottom: 280 });
  assert.equal(visibleMapHeight(800, insets), 520);

  // Панель ниже карты — перекрытия нет.
  assert.deepEqual(
    computeMapInsets({ top: 0, bottom: 800 }, { top: 810, bottom: 900 }, null),
    { top: 0, bottom: 0 },
  );
  // Карта смещена вниз страницы: перекрытие считается в её координатах.
  assert.deepEqual(
    computeMapInsets({ top: 100, bottom: 700 }, { top: 430, bottom: 750 }, null),
    { top: 0, bottom: 270 },
  );
});

test("visualViewport учитывает клавиатуру и прокрутку страницы", () => {
  // Клавиатура уменьшила видимую область до 500px, панель ушла под неё.
  assert.deepEqual(
    computeMapInsets(
      { top: 0, bottom: 800 },
      { top: 740, bottom: 800 },
      { offsetTop: 0, height: 500 },
    ),
    { top: 0, bottom: 300 },
  );
  // Панель выше клавиатуры — нижний inset всё равно до панели.
  assert.deepEqual(
    computeMapInsets(
      { top: 0, bottom: 800 },
      { top: 350, bottom: 800 },
      { offsetTop: 0, height: 500 },
    ),
    { top: 0, bottom: 450 },
  );
  // Страница прокручена вверх: верхняя скрытая часть тоже становится inset'ом.
  const insets = computeMapInsets(
    { top: 0, bottom: 800 },
    { top: 420, bottom: 800 },
    { offsetTop: 100, height: 500 },
  );
  assert.deepEqual(insets, { top: 100, bottom: 380 });
  assert.equal(visibleMapHeight(800, insets), 320);
});

test("нулевая/невалидная карта не даёт отрицательных отступов", () => {
  assert.deepEqual(
    computeMapInsets({ top: 50, bottom: 50 }, { top: 0, bottom: 700 }, { offsetTop: 0, height: 800 }),
    { top: 0, bottom: 0 },
  );
  const insets = computeMapInsets(
    { top: 0, bottom: 800 },
    { top: -50, bottom: 400 },
    null,
  );
  assert.deepEqual(insets, { top: 0, bottom: 800 });
  assert.equal(visibleMapHeight(800, insets), 0);
});

test("смещение камеры — половина нижнего inset вниз по проекции Leaflet", () => {
  assert.deepEqual(cameraCenterOffset({ top: 0, bottom: 300 }), { x: 0, y: 150 });
  assert.deepEqual(cameraCenterOffset({ top: 100, bottom: 380 }), { x: 0, y: 140 });
  assert.deepEqual(cameraCenterOffset({ top: 0, bottom: 0 }), { x: 0, y: 0 });
});

test("offsetCenterForPoint ставит точку в центр области над панелью на разных экранах", () => {
  const point = { x: 1000, y: 2000 };
  const heights = [568, 667, 844, 932];
  const panels = [
    [240, 300],
    [280, 320],
    [320, 420],
    [200, 500],
  ];

  for (let i = 0; i < heights.length; i += 1) {
    const height = heights[i];
    const [panelTop, panelBottom] = panels[i];
    const panelHeight = panelBottom - panelTop;
    const insets = computeMapInsets(
      { top: 0, bottom: height },
      { top: height - panelHeight, bottom: panelBottom },
      null,
    );
    const center = offsetCenterForPoint(point, insets);
    assert.equal(center.x, point.x);
    // Экранная Y точки = H/2 + (point.y - center.y).
    const screenY = height / 2 + (point.y - center.y);
    // Геометрический центр области карты над панелью = (H - panelHeight) / 2.
    assert.ok(Math.abs(screenY - (height - panelHeight) / 2) < 1e-9);
  }
});

test("offsetCenterForPoint учитывает верхний и нижний inset одновременно", () => {
  const point = { x: 250, y: 700 };
  const insets = { top: 100, bottom: 380 };
  const center = offsetCenterForPoint(point, insets);
  assert.equal(center.x, 250);
  assert.equal(center.y, 840);

  const height = 800;
  const screenY = height / 2 + (point.y - center.y);
  const visibleCenterY = insets.top + (height - insets.top - insets.bottom) / 2;
  assert.equal(screenY, visibleCenterY);
  assert.equal(screenY, 260);
});
