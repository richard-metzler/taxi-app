/**
 * Регрессии вокруг оффера заказа и опроса водителя.
 *
 *  1) Видимость заказов: принятый (handledIds) и отклонённый (declinedIds) заказы
 *     не должны показываться — иначе после accept модалка открылась бы заново,
 *     пока reload не обновил state/available.
 *  2) Очередь reload: явный reload() во время фонового опроса не пропускается.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { visibleAvailableOrders } from "../src/features/driver/offerVisibility.ts";
import type { AvailableOrderView } from "../src/shared/driver-types.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative: string) => readFileSync(join(root, relative), "utf8");

function order(id: string): AvailableOrderView {
  const place = { address: `адрес ${id}`, latitude: 56.5, longitude: 84.9 };
  return {
    id,
    pickup: place,
    destination: place,
    distanceToPickupMeters: 1000,
    tripDistanceMeters: 5000,
    tripDurationSeconds: 900,
    price: 50000,
    tariffName: "Комфорт",
    createdAt: "2026-01-01T10:00:00.000Z",
  };
}

test("оффер: принятый заказ не возвращается в список до перезагрузки", () => {
  const available = [order("a"), order("b")];
  const handled = new Set(["a"]);

  // accept помечает заказ обработанным сразу, не дожидаясь reload:
  // в промежуточном рендере (currentOrder ещё null) модалка не должна открыться снова.
  assert.deepEqual(
    visibleAvailableOrders(available, new Set(), handled).map((item) => item.id),
    ["b"],
  );

  // Обработанные заказы не показываются и в списке «рядом».
  assert.deepEqual(
    visibleAvailableOrders(available, new Set(), handled).map((item) => item.id),
    ["b"],
  );
  // Отклонённый заказ скрывается тем же фильтром.
  assert.deepEqual(
    visibleAvailableOrders(available, new Set(["a"]), new Set()).map((item) => item.id),
    ["b"],
  );
});

test("оффер: отклонённый заказ скрыт, а после сбоя отказа возвращается в список", () => {
  const available = [order("a"), order("b")];
  const declined = new Set(["a"]);

  assert.deepEqual(
    visibleAvailableOrders(available, declined, new Set()).map((item) => item.id),
    ["b"],
  );

  // declineOffer упал по сети: заказ убирают из declinedIds, и он снова
  // доступен (модалка покажется заново), а не «завис» до перезагрузки.
  declined.delete("a");
  assert.deepEqual(
    visibleAvailableOrders(available, declined, new Set()).map((item) => item.id),
    ["a", "b"],
  );

  // Незакрытые заказы не трогаются.
  assert.deepEqual(visibleAvailableOrders(available, new Set(), new Set()).map((item) => item.id), ["a", "b"]);
  assert.deepEqual(visibleAvailableOrders([], declined, new Set()), []);
});

test("оффер: фильтр подключён к общему слою водителя", () => {
  const live = read("src/features/driver/DriverLive.tsx");
  assert.ok(live.includes("visibleAvailableOrders("), "filteredAvailable должен собираться через общий фильтр");
  assert.ok(live.includes("setHandledIds((current) => new Set(current).add(orderId))"), "accept должен помечать заказ обработанным");
});

test("очередь reload: запрос во время фонового опроса не пропускается", () => {
  const dashboard = read("src/features/driver/useDriverDashboard.ts");

  // Старый in-flight guard молча выходил из fetchOnce — явный reload после
  // goOnline/accept/act терялся, и интерфейс обновлялся только через 3 секунды.
  assert.ok(!dashboard.includes("inFlight.current) return"), "in-flight guard не должен отбрасывать запрос");

  // Сейчас повтор ставится в один текущий промис, а вызывающий его дожидается.
  assert.ok(dashboard.includes("rerun.current = true"), "повтор должен запоминаться");
  assert.ok(dashboard.includes("return runRef.current"), "вызывающий должен дожидаться идущего запроса");
  assert.ok(dashboard.includes("while (rerun.current)"), "после завершения должен выполняться отложенный повтор");
});
