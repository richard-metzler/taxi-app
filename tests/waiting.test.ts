import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DRIVER_ARRIVAL_MAX_DISTANCE_METERS,
  FREE_WAIT_MS,
  FREE_WAIT_SECONDS,
  formatWaitingTime,
  isWithinArrivalRadius,
  waitingProgress,
  waitingRemainingMs,
} from "../src/core/waiting.ts";
import { DRIVER_TRANSITIONS } from "../src/core/driver-flow.ts";

test("таймер ожидания: 3 минуты считаются от серверной метки прибытия", () => {
  assert.equal(FREE_WAIT_SECONDS, 180);
  const arrived = "2026-12-19T10:00:00.000Z";
  assert.equal(waitingRemainingMs(arrived, "2026-12-19T10:00:00.000Z"), FREE_WAIT_MS);
  assert.equal(waitingRemainingMs(arrived, "2026-12-19T10:00:01.000Z"), 179_000);
  assert.equal(waitingRemainingMs(arrived, "2026-12-19T10:01:30.000Z"), 90_000);
  assert.equal(waitingRemainingMs(arrived, "2026-12-19T10:03:00.000Z"), 0);
  assert.equal(waitingRemainingMs(arrived, "2026-12-19T10:05:00.000Z"), 0, "после истечения — ноль");
  assert.equal(waitingRemainingMs(arrived, "2026-12-19T09:59:00.000Z"), FREE_WAIT_MS, "не больше 3 минут");
  assert.equal(waitingRemainingMs(null, "2026-12-19T10:00:00.000Z"), 0);
  assert.equal(waitingRemainingMs(arrived, null), 0);
});

test("формат таймера и прогресс кольца", () => {
  assert.equal(formatWaitingTime(180_000), "03:00");
  assert.equal(formatWaitingTime(90_000), "01:30");
  assert.equal(formatWaitingTime(1), "00:01");
  assert.equal(formatWaitingTime(0), "00:00");
  assert.equal(formatWaitingTime(-500), "00:00");
  assert.equal(waitingProgress(180_000), 1);
  assert.equal(waitingProgress(90_000), 0.5);
  assert.equal(waitingProgress(0), 0);
  assert.equal(waitingProgress(999_999), 1);
});

test("«Прибыл» доступно только в радиусе 200 метров от точки подачи", () => {
  assert.equal(DRIVER_ARRIVAL_MAX_DISTANCE_METERS, 200);
  assert.equal(isWithinArrivalRadius(0), true);
  assert.equal(isWithinArrivalRadius(199.9), true);
  assert.equal(isWithinArrivalRadius(200), true);
  assert.equal(isWithinArrivalRadius(200.1), false);
  assert.equal(isWithinArrivalRadius(1500), false);
  assert.equal(isWithinArrivalRadius(null), false);
  assert.equal(isWithinArrivalRadius(undefined), false);
  assert.equal(isWithinArrivalRadius(Number.NaN), false);
});

test("кнопка прибытия водителя подписана «Прибыл»", () => {
  assert.equal(DRIVER_TRANSITIONS.arrived.label, "Прибыл");
});
