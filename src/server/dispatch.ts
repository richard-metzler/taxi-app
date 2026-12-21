import "server-only";
import { and, eq, isNull, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { driverLocations, drivers, orderEvents, orders, vehicles, users, type Order, type OrderSimulation } from "@/db/schema";
import { bearingDegrees, lerpLatLng, offsetLatLng, pointAlongPolyline, type LatLng } from "@/core/geo";
import { buildRoute } from "./routing";
import { newId } from "./ids";
import { FREE_WAIT_MS } from "@/core/waiting";
import { sendMaxNotification } from "@/shared/max-notify";

/**
 * ДЕМО-ДИСПЕТЧЕР.
 * Если подходящего свободного реального водителя нет, сервер имитирует назначение
 * и движение автомобиля. Реальные водители работают через src/server/driver.ts.
 * При подключении внешнего диспетчера этот модуль заменяется без изменения клиента.
 */

/** Пауза перед демо-назначением: за это время живой водитель успевает принять заказ. */
const SEARCH_DELAY_MS = 3_000; // 3 секунды
export const SEARCH_TIMEOUT_MS = 600_000; // 10 минут
/**
 * Живому водителю заказ ждёт столько, сколько он может принять сам, прежде чем
 * диспетчер допустит демо-назначение. Раньше заказ «крадывал» симулированный
 * водитель, как только у живого устаревала позиция (фоновая вкладка, свёрнутое окно).
 */
const LIVE_WAIT_MS = 60_000; // 1 минута
const ASSIGNED_TO_ARRIVING_MS = 4_000;
const WAITING_MS = FREE_WAIT_MS;

const EVENT_TEXTS: Record<string, { title: string; body: string }> = {
  driver_assigned: { title: "Водитель найден", body: "Водитель принял ваш заказ" },
  driver_arriving: { title: "Водитель подъезжает", body: "Водитель направляется к вам" },
  driver_waiting: { title: "Водитель ожидает", body: "Автомобиль на месте подачи" },
  in_progress: { title: "Поездка началась", body: "Счастливого пути!" },
  completed: { title: "Поездка завершена", body: "Спасибо за поездку!" },
  cancelled: { title: "Заказ отменён", body: "К сожалению, нет доступных водителей" },
  passenger_cancelled: { title: "Заказ отменён", body: "Вы отменили заказ" },
  driver_declined: { title: "Водитель отказался", body: "Ищем другого водителя" },
  passenger_exiting: { title: "Вы выходите", body: "Водитель получил уведомление, что вы выходите к автомобилю" },
};

async function addEvent(order: Order, type: string): Promise<void> {
  const text = EVENT_TEXTS[type];
  if (!text) return;
  await db.insert(orderEvents).values({
    id: newId(),
    orderId: order.id,
    passengerId: order.passengerId,
    type,
    title: text.title,
    body: text.body,
  });
}

/** Запись события заказа для уведомлений пассажира (используется и интерфейсом водителя). */
export { addEvent as addOrderEvent };

/**
 * Есть ли реальные водители на линии, свободные и подходящие по классу.
 * Пока они есть, имитация не вмешивается: заказ ждёт принятия живым водителем.
 * Свежесть позиции не требуется — важно лишь, что у водителя есть позиция,
 * по которой он видит заказ в списке (listAvailableOrders).
 */
async function hasLiveDrivers(tariffId: string): Promise<boolean> {
  const rows = await db
    .select({ id: drivers.id })
    .from(drivers)
    .innerJoin(vehicles, eq(vehicles.driverId, drivers.id))
    .innerJoin(driverLocations, eq(driverLocations.driverId, drivers.id))
    .where(
      and(
        eq(drivers.isSimulated, false),
        eq(drivers.isApproved, true),
        eq(drivers.isOnline, true),
        eq(drivers.isBusy, false),
        eq(vehicles.tariffId, tariffId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

async function cancelNoDrivers(order: Order, now: Date): Promise<Order> {
  const [updated] = await db
    .update(orders)
    .set({ status: "cancelled", cancelReason: "Нет доступных водителей", cancelledAt: now, updatedAt: now })
    .where(and(eq(orders.id, order.id), eq(orders.status, "searching")))
    .returning();
  if (updated) await addEvent(updated, "cancelled");
  return updated ?? order;
}

async function setDriverLocation(driverId: string, point: LatLng, heading: number): Promise<void> {
  await db
    .update(driverLocations)
    .set({ latitude: point.latitude, longitude: point.longitude, heading, updatedAt: new Date() })
    .where(eq(driverLocations.driverId, driverId));
}

async function tryAssignDriver(order: Order, now: Date): Promise<Order> {
  // Срок поиска считается от последнего возврата в поиск (после отказа водителя он обновляется).
  const searchingMs = now.getTime() - new Date(order.updatedAt).getTime();
  if (await hasLiveDrivers(order.tariffId)) {
    if (searchingMs > SEARCH_TIMEOUT_MS) return cancelNoDrivers(order, now);
    // Живому водителю даём время принять заказ самому; после LIVE_WAIT_MS, если никто
    // не принял, заказ уходит в обычный (демо-)путь, чтобы не зависнуть до таймаута.
    if (searchingMs <= LIVE_WAIT_MS) return order;
  }

  const candidates = await db
    .select({ driver: drivers, vehicle: vehicles })
    .from(drivers)
    .innerJoin(vehicles, eq(vehicles.driverId, drivers.id))
    .where(and(eq(drivers.isSimulated, true), eq(drivers.isBusy, false), eq(vehicles.tariffId, order.tariffId)))
    .limit(1);

  const candidate = candidates[0];
  if (!candidate) {
    return searchingMs > SEARCH_TIMEOUT_MS ? cancelNoDrivers(order, now) : order;
  }

  const pickup = { latitude: order.pickupLat, longitude: order.pickupLng };
  const start = offsetLatLng(pickup, 1200 + Math.random() * 800, Math.random() * 360);
  
  // Строим реальный маршрут от водителя до пассажира
  let approachRoute: [number, number][] = [];
  let approachSeconds = 45;
  try {
    const routeData = await buildRoute(start, pickup);
    if (routeData && routeData.geometry && routeData.geometry.length > 1) {
      approachRoute = routeData.geometry;
      approachSeconds = routeData.durationSeconds || 45;
    }
  } catch (e) {
    console.warn("Не удалось построить маршрут до пассажира, используем прямую:", e);
    approachRoute = [[start.latitude, start.longitude], [pickup.latitude, pickup.longitude]];
  }

  // Атомарно захватываем водителя: только один заказ может пометить его isBusy=true.
  // Это устраняет гонку, когда два заказа назначали бы одного и того же симулированного водителя.
  const [claimed] = await db
    .update(drivers)
    .set({ isBusy: true })
    .where(and(eq(drivers.id, candidate.driver.id), eq(drivers.isBusy, false)))
    .returning({ id: drivers.id });
  if (!claimed) {
    // Водителя уже занял параллельный заказ — пробуем позже.
    return order;
  }

  const [updated] = await db
    .update(orders)
    .set({
      status: "driver_assigned",
      driverId: candidate.driver.id,
      vehicleId: candidate.vehicle.id,
      assignedAt: now,
      updatedAt: now,
      simulation: {
        driverStartLat: start.latitude,
        driverStartLng: start.longitude,
        approachSeconds: approachSeconds,
        rideSeconds: Math.max(30, Math.min(90, Math.round(order.durationSeconds / 20))),
        approachRoute, // Сохраняем маршрут по дорогам
      } satisfies OrderSimulation,
    })
    .where(and(eq(orders.id, order.id), eq(orders.status, "searching"), isNull(orders.driverId)))
    .returning();
  if (!updated) {
    // Заказ уже назначен/отменён — освобождаем водителя.
    await db.update(drivers).set({ isBusy: false }).where(eq(drivers.id, candidate.driver.id));
    return order;
  }

  await setDriverLocation(candidate.driver.id, start, bearingDegrees(start, pickup));
  await addEvent(updated, "driver_assigned");
  
  // Отправляем push пассажиру, если он офлайн — в фоне, чтобы не задерживать ответ GET заказа.
  const [passenger] = await db.select({ phone: users.phone }).from(users).where(eq(users.id, updated.passengerId));
  if (passenger?.phone && passenger.phone.startsWith("max_")) {
    const maxId = passenger.phone.replace("max_", "");
    const vehicleInfo = `${candidate.vehicle.brand} ${candidate.vehicle.model}, ${candidate.vehicle.color}, ${candidate.vehicle.plate}`;
    void sendMaxNotification(
      maxId,
      `🚖 Водитель найден!\nИмя: ${candidate.driver.name}\nАвто: ${vehicleInfo}`,
    );
  }
  
  return updated;
}

async function transition(order: Order, from: Order["status"], patch: Partial<Order>, eventType: string): Promise<Order> {
  const [updated] = await db
    .update(orders)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(orders.id, order.id), eq(orders.status, from)))
    .returning();
  if (!updated) return order;
  await addEvent(updated, eventType);
  return updated;
}

/** Продвигает имитацию заказа в соответствии с прошедшим временем. Возвращает актуальный заказ. */
export async function advanceSimulation(order: Order): Promise<Order> {
  const now = new Date();
  let current = order;

  if (current.status === "searching") {
    // Демо-назначение происходит через несколько секунд. При живых водителях
    // tryAssignDriver не вмешивается и ждёт реального принятия до срока поиска.
    if (now.getTime() - new Date(current.createdAt).getTime() < SEARCH_DELAY_MS) return current;
    current = await tryAssignDriver(current, now);
  }

  const sim = current.simulation;
  if (!sim || !current.driverId || !current.assignedAt) return current;
  const driverId: string = current.driverId;
  const assignedAtMs = new Date(current.assignedAt).getTime();

  const pickup = { latitude: current.pickupLat, longitude: current.pickupLng };
  const start = { latitude: sim.driverStartLat, longitude: sim.driverStartLng };

  if (current.status === "driver_assigned") {
    if (now.getTime() - assignedAtMs >= ASSIGNED_TO_ARRIVING_MS) {
      current = await transition(current, "driver_assigned", { status: "driver_arriving" }, "driver_arriving");
    }
  }

  if (current.status === "driver_arriving") {
    const elapsed = (now.getTime() - assignedAtMs - ASSIGNED_TO_ARRIVING_MS) / 1000;
    const progress = elapsed / sim.approachSeconds;
    if (progress >= 1) {
      await setDriverLocation(driverId, pickup, 0);
      current = await transition(
        current,
        "driver_arriving",
        { status: "driver_waiting", arrivedAt: now, passengerExitingAt: null },
        "driver_waiting",
      );
    } else {
      // Двигаемся по маршруту (если он есть), иначе по прямой
      const route = sim.approachRoute || [[start.latitude, start.longitude], [pickup.latitude, pickup.longitude]];
      const p = pointAlongPolyline(route, progress);
      const pNext = pointAlongPolyline(route, Math.min(1, progress + 0.02));
      await setDriverLocation(driverId, p, bearingDegrees(p, pNext));
    }
  }

  if (current.status === "driver_waiting" && current.arrivedAt) {
    if (now.getTime() - new Date(current.arrivedAt).getTime() >= WAITING_MS) {
      current = await transition(current, "driver_waiting", { status: "in_progress", startedAt: now }, "in_progress");
    }
  }

  if (current.status === "in_progress" && current.startedAt) {
    const progress = (now.getTime() - new Date(current.startedAt).getTime()) / 1000 / sim.rideSeconds;
    const route = current.routeGeometry;
    if (progress >= 1) {
      const dest = { latitude: current.destinationLat, longitude: current.destinationLng };
      await setDriverLocation(driverId, dest, 0);
      // Завершение: сервер фиксирует итоговую стоимость и закрывает заказ.
      current = await transition(
        current,
        "in_progress",
        { status: "completed", completedAt: now, finalPrice: current.estimatedPrice },
        "completed",
      );
      await db.update(drivers).set({ isBusy: false }).where(eq(drivers.id, driverId));
    } else {
      const p = pointAlongPolyline(route, progress);
      const pNext = pointAlongPolyline(route, Math.min(1, progress + 0.02));
      await setDriverLocation(driverId, p, bearingDegrees(p, pNext));
    }
  }

  return current;
}

/** Освобождает имитируемого водителя, если заказ отменён. */
export async function releaseDriver(driverId: string | null): Promise<void> {
  if (!driverId) return;
  await db.update(drivers).set({ isBusy: false }).where(eq(drivers.id, driverId));
}

/** Статусы, при которых поездка выполняется (новый заказ недоступен). */
export const ACTIVE_STATUSES: Order["status"][] = [
  "searching",
  "driver_assigned",
  "driver_arriving",
  "driver_waiting",
  "in_progress",
];

/** Статусы, при которых пассажир может отменить заказ. */
export const CANCELLABLE_STATUSES: Order["status"][] = [
  "searching",
  "driver_assigned",
  "driver_arriving",
  "driver_waiting",
];

export { notInArray };
