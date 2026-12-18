import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildDriverRoutePoints,
  closestPointOnRoute,
  DRIVER_ROUTE_MIN_DISTANCE_M,
  DRIVER_ROUTE_MIN_INTERVAL_MS,
  isUsableRouteGeometry,
  shouldRequestDriverRoute,
  sliceRouteFromPoint,
  type DriverRouteRequest,
  type RoutePoint,
} from "../src/features/map/route-geometry.ts";

const pickup = { latitude: 56.01, longitude: 84.1 };
const roadRoute: RoutePoint[] = [
  [56.0, 84.0],
  [56.0, 84.1],
  [56.01, 84.1],
];

test("валидация геометрии маршрута", () => {
  assert.equal(isUsableRouteGeometry(roadRoute), true);
  assert.equal(isUsableRouteGeometry(null), false);
  assert.equal(isUsableRouteGeometry(undefined), false);
  assert.equal(isUsableRouteGeometry([]), false);
  assert.equal(isUsableRouteGeometry([[56.0, 84.0]]), false);
  assert.equal(isUsableRouteGeometry([[56.0, 84.0], [95, 84.1]]), false);
  assert.equal(isUsableRouteGeometry([[56.0, 84.0], [56.0, NaN]]), false);
  assert.equal(isUsableRouteGeometry([["56", "84"], [56, 84]]), false);
});

test("частота запросов маршрута ограничена интервалом и порогом смещения", () => {
  const destination = { latitude: 56.01, longitude: 84.1 };
  const origin = { latitude: 56.0, longitude: 84.0 };
  const start = 100_000;
  const last: DriverRouteRequest = { origin, destination, requestedAt: start };

  assert.equal(shouldRequestDriverRoute(null, { origin, destination, now: start }), true);
  assert.equal(
    shouldRequestDriverRoute(last, {
      origin: { latitude: 56.01, longitude: 84.0 },
      destination,
      now: start + 1_000,
    }),
    false,
  );
  assert.equal(
    shouldRequestDriverRoute(last, {
      origin: { latitude: 56.0 + 0.0001, longitude: 84.0 },
      destination,
      now: start + DRIVER_ROUTE_MIN_INTERVAL_MS,
    }),
    false,
  );
  assert.equal(
    shouldRequestDriverRoute(last, {
      origin: { latitude: 56.0 + 0.001, longitude: 84.0 },
      destination,
      now: start + DRIVER_ROUTE_MIN_INTERVAL_MS,
    }),
    true,
  );
  assert.ok(DRIVER_ROUTE_MIN_DISTANCE_M > 0);
  assert.equal(
    shouldRequestDriverRoute(
      last,
      {
        origin: { latitude: 56.0 + 0.0001, longitude: 84.0 },
        destination,
        now: start + 1_000,
      },
      { minIntervalMs: 500, minDistanceMeters: 5 },
    ),
    true,
  );
  assert.equal(
    shouldRequestDriverRoute(last, {
      origin,
      destination: { latitude: 56.02, longitude: 84.12 },
      now: start + 10,
    }),
    true,
  );
});

test("ближайшая точка маршрута проецируется на сегмент", () => {
  const closest = closestPointOnRoute(roadRoute, { latitude: 56.0, longitude: 84.05 });
  assert.ok(closest);
  assert.equal(closest.segmentIndex, 0);
  assert.ok(Math.abs(closest.t - 0.5) < 1e-6);
  assert.ok(Math.abs(closest.point[0] - 56.0) < 1e-9);
  assert.ok(Math.abs(closest.point[1] - 84.05) < 1e-6);
  assert.ok(closest.distanceMeters < 1);

  const offRoute = closestPointOnRoute(roadRoute, { latitude: 56.001, longitude: 84.05 });
  assert.ok(offRoute);
  assert.equal(offRoute.segmentIndex, 0);
  assert.ok(Math.abs(offRoute.distanceMeters - 111.3) < 2);

  assert.equal(closestPointOnRoute([[56.0, 84.0]], { latitude: 56, longitude: 84 }), null);
});

test("маршрут обрезается по текущей позиции: пройденная часть исчезает", () => {
  const firstSegment = sliceRouteFromPoint(roadRoute, { latitude: 56.0, longitude: 84.05 });
  assert.equal(firstSegment.length, 3);
  assert.deepEqual(firstSegment[0], [56.0, 84.05]);
  assert.deepEqual(firstSegment[1], [56.0, 84.1]);
  assert.deepEqual(firstSegment[2], [56.01, 84.1]);

  const secondSegment = sliceRouteFromPoint(roadRoute, { latitude: 56.005, longitude: 84.1 });
  assert.equal(secondSegment.length, 2);
  assert.deepEqual(secondSegment[0], [56.005, 84.1]);
  assert.deepEqual(secondSegment[1], [56.01, 84.1]);

  const atDestination = sliceRouteFromPoint(roadRoute, pickup);
  assert.equal(atDestination.length, 1);
  assert.deepEqual(atDestination[0], [56.01, 84.1]);

  assert.deepEqual(sliceRouteFromPoint([[56.0, 84.0]], { latitude: 56, longitude: 84 }), []);
});

test("пунктир водителя: дорожный маршрут или временная прямая как fallback", () => {
  const driver = { latitude: 56.0, longitude: 84.05 };
  const routed = buildDriverRoutePoints(driver, pickup, roadRoute);
  assert.equal(routed.length, 3);
  assert.deepEqual(routed[0], [56.0, 84.05]);
  assert.deepEqual(routed[2], [56.01, 84.1]);

  const fallback = buildDriverRoutePoints(driver, pickup, null);
  assert.deepEqual(fallback, [
    [56.0, 84.05],
    [56.01, 84.1],
  ]);

  const invalid = buildDriverRoutePoints(driver, pickup, [[56.0, 84.0]]);
  assert.deepEqual(invalid, [
    [56.0, 84.05],
    [56.01, 84.1],
  ]);

  const arrived = buildDriverRoutePoints(pickup, pickup, roadRoute);
  assert.deepEqual(arrived, []);
});
