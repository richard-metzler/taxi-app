/**
 * Регрессия: водитель не снимается с линии автоматически.
 * Причина инцидента: на экране водителя был эффект размонтирования (cleanup эффекта с
 * пустыми зависимостями), который дёргал api.driver.setStatus(false). После завершения
 * поездки водитель уходит с экрана заказа/открывает историю — страница размонтируется,
 * и смена автоматически закрывалась без действия водителя.
 *
 * Проверяем два инварианта:
 *  1) на клиенте уход с линии возможен только из явного обработчика goOffline (кнопка «Уйти с линии»);
 *  2) сервер (обработчик завершения заказа и фоновые задачи) не меняет isOnline.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative: string) => readFileSync(join(root, relative), "utf8");

test("клиент: уход с линии только по явному действию водителя (кнопка «Уйти с линии»)", () => {
  const page = read("src/app/(driver)/driver/page.tsx");

  const calls = page.match(/setStatus\(false\)/g) ?? [];
  assert.equal(calls.length, 1, "на экране водителя допустим ровно один вызов setStatus(false) — в обработчике goOffline");

  const goOfflineAt = page.indexOf("const goOffline");
  const callAt = page.indexOf("setStatus(false)");
  // Граница — следующий обработчик после goOffline (accept теперь в общем слое).
  const nextHandlerAt = page.indexOf("const act", goOfflineAt);
  assert.ok(goOfflineAt >= 0, "должен существовать явный обработчик goOffline");
  assert.ok(callAt > goOfflineAt && nextHandlerAt > goOfflineAt && callAt < nextHandlerAt, "setStatus(false) должен вызываться только внутри goOffline");

  // Общий слой (layout) опрашивает и передаёт позицию, но не снимает с линии.
  const live = read("src/features/driver/DriverLive.tsx");
  assert.ok(!live.includes("setStatus(false)"), "DriverLiveProvider не должен снимать водителя с линии");

  // Эффект размонтирования, снимавший водителя с линии при уходе со страницы, удалён.
  assert.ok(!page.includes("При уходе со страницы"), "не должен существовать авто-уход с линии при размонтировании");
  assert.ok(!page.includes('import("@/shared/api")'), "fire-and-forget ухода с линии при размонтировании удалён");

  // Явная кнопка ухода с линии сохранена.
  const panels = read("src/features/driver/DriverPanels.tsx");
  assert.ok(panels.includes('id="driver-go-offline"'), "кнопка «Уйти с линии» должна остаться в панели водителя");
});

test("клиент: опрос и позиция живут в layout и доступны на всех экранах водителя", () => {
  // Водитель на линии не должен «терять связь», уходя в историю/настройки:
  // polling и sendLocation подняты в общий layout, а не висят на /driver.
  const layout = read("src/app/(driver)/layout.tsx");
  assert.ok(layout.includes("DriverLiveProvider"), "layout водителя должен монтировать DriverLiveProvider");

  const page = read("src/app/(driver)/driver/page.tsx");
  assert.ok(page.includes("useDriverLive"), "страница водителя потребляет общий слой");
  assert.ok(!page.includes("useDriverDashboard()"), "опрос не должен дублироваться на странице");
  assert.ok(!page.includes("useDriverLocation("), "передача позиции не должна дублироваться на странице");
});

test("сервер: завершение поездки и фоновые задачи не меняют статус линии водителя", () => {
  const driverServer = read("src/server/driver.ts");

  // performDriverAction (в том числе complete) не трогает isOnline.
  const actionStart = driverServer.indexOf("export async function performDriverAction");
  assert.ok(actionStart >= 0, "обработчик действий водителя должен существовать");
  const actionEnd = driverServer.indexOf("export async function", actionStart + 10);
  const actionBody = driverServer.slice(actionStart, actionEnd > 0 ? actionEnd : undefined);
  assert.ok(!actionBody.includes("isOnline"), "действия водителя (включая завершение заказа) не должны менять isOnline");
  assert.ok(actionBody.includes("set({ isBusy: false })"), "после завершения заказа водитель освобождается от заказа (isBusy), но остаётся на линии");

  // Серверный модуль в целом не снимает водителей с линии.
  assert.ok(!driverServer.includes("isOnline: false"), "src/server/driver.ts не должен содержать авто-ухода с линии");

  // Фоновая рассылка/перевод заказов в cancelled не влияет на линию водителя.
  const dispatch = read("src/server/dispatch.ts");
  assert.ok(!dispatch.includes("isOnline: false"), "фоновые задачи не должны переводить водителя офлайн");
  assert.ok(!dispatch.includes(".set({ isOnline"), "фоновые задачи не должны менять статус линии");
});
