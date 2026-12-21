import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, isNull, lte, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { declinedOrders, driverLocations, drivers, orders, tariffs, users, vehicles, type Driver, type Order } from "@/db/schema";
import { AppError, Errors } from "@/core/errors";
import { DRIVER_TRANSITIONS, canDeclineStatus, isDriverAction, nextDriverAction } from "@/core/driver-flow";
import { haversineMeters, isValidLatLng, type LatLng } from "@/core/geo";
import { DRIVER_ARRIVAL_MAX_DISTANCE_METERS, isWithinArrivalRadius } from "@/core/waiting";
import type {
  AvailableOrderView,
  DriverOrderView,
  DriverStateView,
  DriverTripView,
  DriverVehicleView,
} from "@/shared/driver-types";
import { resolveSession } from "./auth";
import { newId } from "./ids";
import { sendMaxNotification } from "@/shared/max-notify";
import { addOrderEvent, SEARCH_TIMEOUT_MS } from "./dispatch";
import { recordAuthDiagnostic } from "./diagnostics";

/** Заказы дальше этого расстояния от водителя ему не предлагаются. */
export const MAX_PICKUP_DISTANCE_KM = 120;

const ACTIVE_DRIVER_STATUSES: Order["status"][] = ["driver_assigned", "driver_arriving", "driver_waiting", "in_progress"];

/** Требует авторизованного водителя и возвращает его профиль. Роль проверяется сервером. */
export async function requireDriver(): Promise<{ driver: Driver }> {
  const session = await resolveSession();
  if (!session) {
    await recordAuthDiagnostic("unauthorized", null);
    throw Errors.unauthorized();
  }
  if (session.user.role !== "driver") {
    throw new AppError("forbidden", "Этот раздел предназначен для водителей", 403);
  }
  const [driver] = await db.select().from(drivers).where(eq(drivers.userId, session.user.id));
  if (!driver) throw new AppError("driver_profile_missing", "Профиль водителя не найден", 404);
  return { driver };
}

async function loadVehicle(driverId: string): Promise<DriverVehicleView & { id: string }> {
  const [row] = await db
    .select({ vehicle: vehicles, tariffName: tariffs.name })
    .from(vehicles)
    .leftJoin(tariffs, eq(tariffs.id, vehicles.tariffId))
    .where(eq(vehicles.driverId, driverId))
    .limit(1);
  if (!row) throw new AppError("vehicle_missing", "Не указан автомобиль водителя", 409);
  const { vehicle } = row;
  return {
    id: vehicle.id,
    brand: vehicle.brand,
    model: vehicle.model,
    color: vehicle.color,
    plate: vehicle.plate,
    tariffId: vehicle.tariffId,
    tariffName: row.tariffName ?? vehicle.tariffId,
  };
}

async function loadLocation(driverId: string): Promise<LatLng | null> {
  const [row] = await db.select().from(driverLocations).where(eq(driverLocations.driverId, driverId));
  return row ? { latitude: row.latitude, longitude: row.longitude } : null;
}

/** Атомарный upsert позиции в PostgreSQL по первичному ключу водителя. */
async function upsertLocation(driverId: string, point: LatLng, heading: number): Promise<void> {
  const updatedAt = new Date();
  const values = { latitude: point.latitude, longitude: point.longitude, heading, updatedAt };
  await db
    .insert(driverLocations)
    .values({ driverId, ...values })
    .onConflictDoUpdate({ target: driverLocations.driverId, set: values });
}

/** Состояние водителя: профиль, автомобиль и текущий заказ. */
export async function getDriverState(driver: Driver): Promise<DriverStateView> {
  const vehicle = await loadVehicle(driver.id).catch(() => null);
  const location = await loadLocation(driver.id);
  const [row] = await db
    .select({ order: orders, passenger: users, tariffName: tariffs.name })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.passengerId))
    .leftJoin(tariffs, eq(tariffs.id, orders.tariffId))
    .where(and(eq(orders.driverId, driver.id), inArray(orders.status, ACTIVE_DRIVER_STATUSES)))
    .orderBy(desc(orders.createdAt))
    .limit(1);

  const currentOrder: DriverOrderView | null = row
    ? (() => {
        const { order, passenger } = row;
        const pickup = { latitude: order.pickupLat, longitude: order.pickupLng };
        const distanceToPickupMeters = location ? Math.round(haversineMeters(location, pickup)) : null;
        const nextAction = nextDriverAction(order.status);
        return {
          id: order.id,
          status: order.status,
          pickup: { address: order.pickupAddress, ...pickup },
          destination: {
            address: order.destinationAddress,
            latitude: order.destinationLat,
            longitude: order.destinationLng,
          },
          tariffName: row.tariffName ?? order.tariffId,
          price: order.finalPrice ?? order.estimatedPrice,
          distanceMeters: order.distanceMeters,
          durationSeconds: order.durationSeconds,
          routeGeometry: order.routeGeometry,
          passenger: { name: passenger.name || "Пассажир", phone: passenger.phone },
          createdAt: new Date(order.createdAt).toISOString(),
          arrivedAt: order.arrivedAt ? new Date(order.arrivedAt).toISOString() : null,
          passengerExitingAt: order.passengerExitingAt ? new Date(order.passengerExitingAt).toISOString() : null,
          distanceToPickupMeters,
          canArrive: nextAction?.action === "arrived" ? isWithinArrivalRadius(distanceToPickupMeters) : true,
          nextAction,
          canDecline: canDeclineStatus(order.status),
        };
      })()
    : null;

  return {
    driver: {
      id: driver.id,
      name: driver.name,
      rating: driver.rating,
      isOnline: driver.isOnline,
      isApproved: driver.isApproved,
      vehicle: vehicle
        ? {
            brand: vehicle.brand,
            model: vehicle.model,
            color: vehicle.color,
            plate: vehicle.plate,
            tariffId: vehicle.tariffId,
            tariffName: vehicle.tariffName,
          }
        : null,
    },
    currentOrder,
    serverNow: new Date().toISOString(),
  };
}

/** Выход на линию (нужна текущая позиция) и уход с линии (нельзя во время заказа). */
export async function setDriverOnline(driver: Driver, online: boolean, position: unknown): Promise<{ isOnline: boolean }> {
  if (online) {
    if (!driver.isApproved) {
      throw new AppError("not_approved", "Ваша анкета еще на модерации. Дождитесь одобрения.", 403);
    }
    await loadVehicle(driver.id);
    if (!isValidLatLng(position as Partial<LatLng>)) {
      throw Errors.validation("Не удалось определить местоположение. Разрешите доступ к геолокации.");
    }
    await upsertLocation(driver.id, position as LatLng, 0);
  } else if (driver.isBusy) {
    throw new AppError("driver_busy", "Завершите текущий заказ, прежде чем уйти с линии", 409);
  }
  await db.update(drivers).set({ isOnline: online }).where(eq(drivers.id, driver.id));
  return { isOnline: online };
}

/** Текущая позиция водителя. Пассажир видит её в реальном времени. */
export async function updateDriverLocation(driver: Driver, body: Record<string, unknown>): Promise<void> {
  const point = { latitude: body.latitude, longitude: body.longitude } as Partial<LatLng>;
  if (!isValidLatLng(point)) throw Errors.validation("Некорректные координаты");
  const rawHeading = typeof body.heading === "number" && Number.isFinite(body.heading) ? body.heading : 0;
  const heading = ((rawHeading % 360) + 360) % 360;
  await upsertLocation(driver.id, point, heading);
}

/** Заказы в поиске рядом с водителем, подходящие по классу автомобиля. */
export async function listAvailableOrders(driver: Driver): Promise<AvailableOrderView[]> {
  if (!driver.isOnline || driver.isBusy) return [];
  const vehicle = await loadVehicle(driver.id);
  const location = await loadLocation(driver.id);
  if (!location) return [];

  // Получаем ID заказов, от которых водитель уже отказался.
  // Ограничиваем выборку свежими отказами: история растёт бесконечно, а в SQL
  // участвуют только те записи, которые ещё могут встретиться в поиске.
  const declinedIds = await db
    .select({ orderId: declinedOrders.orderId })
    .from(declinedOrders)
    .where(eq(declinedOrders.driverId, driver.id))
    .orderBy(desc(declinedOrders.createdAt))
    .limit(1000);
  const declinedOrderIds = declinedIds.map((d) => d.orderId);

  // Грубый отсев в SQL: прямоугольник вокруг водителя радиусом MAX_PICKUP_DISTANCE_KM.
  // Точная проверка по haversine остаётся ниже — после выборки.
  const latDelta = (MAX_PICKUP_DISTANCE_KM * 1000) / 111_320;
  const lngDelta = latDelta / Math.max(0.01, Math.cos((location.latitude * Math.PI) / 180));

  // Сортировка по приближённому расстоянию (плоское приближение, только для порядка):
  // иначе limit отбирал бы первые по времени заказы, и ближайшие могли не попасть
  // в выборку и не доехать до точного slice(0, 10).
  const pickupDistanceApprox = sql<number>`sqrt(
    power((${orders.pickupLat} - ${location.latitude}) * 111320, 2) +
    power((${orders.pickupLng} - ${location.longitude}) * 111320 * cos(radians(${location.latitude})), 2)
  )`;

  const rows = await db
    .select({ order: orders, tariffName: tariffs.name })
    .from(orders)
    .leftJoin(tariffs, eq(tariffs.id, orders.tariffId))
    .where(
      and(
        eq(orders.status, "searching"),
        isNull(orders.driverId),
        eq(orders.tariffId, vehicle.tariffId),
        gt(orders.updatedAt, new Date(Date.now() - SEARCH_TIMEOUT_MS)),
        gte(orders.pickupLat, location.latitude - latDelta),
        lte(orders.pickupLat, location.latitude + latDelta),
        gte(orders.pickupLng, location.longitude - lngDelta),
        lte(orders.pickupLng, location.longitude + lngDelta),
        declinedOrderIds.length > 0 ? notInArray(orders.id, declinedOrderIds) : undefined,
      ),
    )
    .orderBy(pickupDistanceApprox, asc(orders.createdAt))
    .limit(200);

  return rows
    .map((row: { order: Order; tariffName: string | null }) => {
      const { order, tariffName } = row;
      return {
      id: order.id,
      pickup: { address: order.pickupAddress, latitude: order.pickupLat, longitude: order.pickupLng },
      destination: {
        address: order.destinationAddress,
        latitude: order.destinationLat,
        longitude: order.destinationLng,
      },
      distanceToPickupMeters: Math.round(haversineMeters(location, { latitude: order.pickupLat, longitude: order.pickupLng })),
      tripDistanceMeters: order.distanceMeters,
      tripDurationSeconds: order.durationSeconds,
      price: order.estimatedPrice,
      tariffName: tariffName ?? order.tariffId,
      createdAt: new Date(order.createdAt).toISOString(),
    };
    })
    .filter((item: AvailableOrderView) => item.distanceToPickupMeters <= MAX_PICKUP_DISTANCE_KM * 1000)
    .sort((a: AvailableOrderView, b: AvailableOrderView) => a.distanceToPickupMeters - b.distanceToPickupMeters)
    .slice(0, 10);
}

/** Принятие заказа. Занять заказ может только один водитель — проверка атомарная. */
export async function acceptOrder(driver: Driver, orderId: string): Promise<void> {
  if (!driver.isApproved) throw new AppError("not_approved", "Ваша анкета еще на модерации.", 403);
  if (!driver.isOnline) throw new AppError("driver_offline", "Выйдите на линию, чтобы принимать заказы", 409);
  const vehicle = await loadVehicle(driver.id);
  const location = await loadLocation(driver.id);
  if (!location) throw Errors.validation("Не удалось определить местоположение");

  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!order) throw Errors.notFound("Заказ");
  const searchExpired = Date.now() - new Date(order.updatedAt).getTime() > SEARCH_TIMEOUT_MS;
  if (order.status !== "searching" || order.driverId || searchExpired) {
    throw new AppError("order_unavailable", "Заказ уже принят другим водителем или отменён", 409);
  }
  if (order.tariffId !== vehicle.tariffId) {
    throw new AppError("wrong_class", "Этот заказ предназначен для другого класса автомобиля", 403);
  }
  const distance = haversineMeters(location, { latitude: order.pickupLat, longitude: order.pickupLng });
  if (distance > MAX_PICKUP_DISTANCE_KM * 1000) {
    throw new AppError("too_far", "Пассажир слишком далеко от вас", 409);
  }

  // Атомарный UPDATE ... RETURNING: заказ сможет захватить только один водитель.
  const busyClaim = await db
    .update(drivers)
    .set({ isBusy: true })
    .where(and(eq(drivers.id, driver.id), eq(drivers.isBusy, false), eq(drivers.isOnline, true)))
    .returning({ id: drivers.id });
  if (busyClaim.length === 0) throw new AppError("driver_busy", "У вас уже есть активный заказ", 409);

  const now = new Date();
  const claimed = await db
    .update(orders)
    .set({
      status: "driver_assigned",
      driverId: driver.id,
      vehicleId: vehicle.id,
      assignedAt: now,
      arrivedAt: null,
      passengerExitingAt: null,
      startedAt: null,
      updatedAt: now,
      simulation: null,
    })
    .where(and(eq(orders.id, order.id), eq(orders.status, "searching"), isNull(orders.driverId)))
    .returning();
  if (claimed.length === 0) {
    await db.update(drivers).set({ isBusy: false }).where(eq(drivers.id, driver.id));
    throw new AppError("order_unavailable", "Заказ уже принят другим водителем или отменён", 409);
  }
  await addOrderEvent(claimed[0], "driver_assigned");
}

const ACTION_EVENT: Record<string, string> = {
  depart: "driver_arriving",
  arrived: "driver_waiting",
  start: "in_progress",
  complete: "completed",
};

/**
 * Действие водителя над заказом. Сервер проверяет, что заказ принадлежит этому водителю
 * и что переход допустим из текущего статуса. Итоговую стоимость фиксирует сервер.
 */
export async function performDriverAction(driver: Driver, orderId: string, rawAction: unknown): Promise<{ status: Order["status"] }> {
  if (!isDriverAction(rawAction)) throw Errors.validation("Неизвестное действие");
  const action = rawAction;
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!order) throw Errors.notFound("Заказ");
  if (order.driverId !== driver.id) throw Errors.forbidden();
  const now = new Date();

  if (action === "decline") {
    if (!canDeclineStatus(order.status)) throw new AppError("cannot_decline", "От заказа уже нельзя отказаться", 409);
    const [returned] = await db
      .update(orders)
      .set({
        status: "searching",
        driverId: null,
        vehicleId: null,
        assignedAt: null,
        arrivedAt: null,
        passengerExitingAt: null,
        simulation: null,
        updatedAt: now,
      })
      .where(and(eq(orders.id, order.id), eq(orders.driverId, driver.id), inArray(orders.status, ["driver_assigned", "driver_arriving", "driver_waiting"])))
      .returning();
    if (!returned) throw new AppError("cannot_decline", "От заказа уже нельзя отказаться", 409);
    // Запоминаем отказ: такой заказ больше не будет предложен этому водителю.
    // Повторный отказ от того же заказа не должен падать на уникальном индексе.
    await db.insert(declinedOrders).values({ id: newId(), driverId: driver.id, orderId: order.id }).onConflictDoNothing();
    await db.update(drivers).set({ isBusy: false }).where(eq(drivers.id, driver.id));
    await addOrderEvent(returned, "driver_declined");

    // Отправляем уведомление пассажиру об отказе — в фоне, не блокируем действие водителя.
    try {
      const [passenger] = await db.select({ phone: users.phone }).from(users).where(eq(users.id, returned.passengerId));
      if (passenger?.phone && passenger.phone.startsWith("max_")) {
        const maxId = passenger.phone.replace("max_", "");
        void sendMaxNotification(maxId, "❌ Водитель отказался от вашего заказа. Ищем другого водителя...");
      }
    } catch (e) {
      console.error("[LOG] [Server] Ошибка уведомления об отказе:", e);
    }

    return { status: returned.status };
  }

  const step = DRIVER_TRANSITIONS[action];
  if (action === "arrived") {
    // «Прибыл» доступно только в радиусе 200 м от точки подачи — проверка по позиции из БД,
    // а не по данным, которые присылает клиент.
    if (order.status !== step.from) {
      throw new AppError("invalid_transition", "Действие недоступно в текущем статусе заказа", 409);
    }
    const location = await loadLocation(driver.id);
    if (!location) {
      throw new AppError("location_unavailable", "Не удалось определить ваше местоположение. Разрешите доступ к геолокации.", 409);
    }
    const distance = haversineMeters(location, { latitude: order.pickupLat, longitude: order.pickupLng });
    if (distance > DRIVER_ARRIVAL_MAX_DISTANCE_METERS) {
      throw new AppError(
        "too_far_from_pickup",
        `До точки подачи ${Math.round(distance)} м. «Прибыл» доступно не дальше ${DRIVER_ARRIVAL_MAX_DISTANCE_METERS} м.`,
        409,
      );
    }
  }
  const patch: Partial<Order> = { status: step.to, updatedAt: now };
  if (action === "arrived") {
    patch.arrivedAt = now;
    // Новый этап ожидания начинается с чистой меткой «Выхожу».
    patch.passengerExitingAt = null;
  }
  if (action === "start") patch.startedAt = now;
  if (action === "complete") {
    patch.completedAt = now;
    patch.finalPrice = order.estimatedPrice;
  }
  const [updated] = await db
    .update(orders)
    .set(patch)
    .where(and(eq(orders.id, order.id), eq(orders.driverId, driver.id), eq(orders.status, step.from)))
    .returning();
  if (!updated) throw new AppError("invalid_transition", "Действие недоступно в текущем статусе заказа", 409);
  if (action === "complete") await db.update(drivers).set({ isBusy: false }).where(eq(drivers.id, driver.id));
  await addOrderEvent(updated, ACTION_EVENT[action]);
  return { status: updated.status };
}

/**
 * Водитель отказался от ещё не принятого оффера.
 * Записываем отказ в БД, чтобы заказ больше не предлагался этому водителю
 * даже после перезагрузки страницы (declinedOrders учитывается в listAvailableOrders).
 */
export async function declineOffer(driver: Driver, orderId: string): Promise<void> {
  if (!driver.isApproved) throw new AppError("not_approved", "Ваша анкета еще на модерации.", 403);
  if (!driver.isOnline || driver.isBusy) {
    throw new AppError("driver_offline", "Чтобы пропустить заказ, выйдите на линию и завершите текущий заказ", 409);
  }
  const vehicle = await loadVehicle(driver.id);
  const location = await loadLocation(driver.id);
  if (!location) throw Errors.validation("Не удалось определить местоположение");
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!order) throw Errors.notFound("Заказ");
  // Как и в acceptOrder: просроченный оффер (вышедший из окна поиска) не принимаем.
  const searchExpired = Date.now() - new Date(order.updatedAt).getTime() > SEARCH_TIMEOUT_MS;
  if (order.status !== "searching" || order.driverId || searchExpired) {
    throw new AppError("order_unavailable", "Заказ уже недоступен", 409);
  }
  if (order.tariffId !== vehicle.tariffId) {
    throw new AppError("wrong_class", "Этот заказ предназначен для другого класса автомобиля", 403);
  }
  if (haversineMeters(location, { latitude: order.pickupLat, longitude: order.pickupLng }) > MAX_PICKUP_DISTANCE_KM * 1000) {
    throw new AppError("too_far", "Пассажир слишком далеко от вас", 409);
  }
  // onConflictDoNothing защищает от повторного отказа (уникальный индекс в schema).
  await db.insert(declinedOrders).values({ id: newId(), driverId: driver.id, orderId }).onConflictDoNothing();
}

/** Поездки водителя: завершённые, оплаченные и отменённые после принятия. */
export async function listDriverTrips(driver: Driver): Promise<DriverTripView[]> {
  const rows = await db
    .select({ order: orders, passenger: users, tariffName: tariffs.name })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.passengerId))
    .leftJoin(tariffs, eq(tariffs.id, orders.tariffId))
    .where(and(eq(orders.driverId, driver.id), inArray(orders.status, ["completed", "cancelled"])))
    .orderBy(desc(orders.createdAt))
    .limit(100);
  return rows.map((row: { order: Order; passenger: { name: string }; tariffName: string | null }) => {
    const { order, passenger, tariffName } = row;
    return {
    id: order.id,
    status: order.status,
    createdAt: new Date(order.createdAt).toISOString(),
    // Дата завершения — для отменённых поездок её нет, берём дату создания.
    completedAt: order.completedAt ? new Date(order.completedAt).toISOString() : null,
    pickupAddress: order.pickupAddress,
    destinationAddress: order.destinationAddress,
    price: order.finalPrice ?? order.estimatedPrice,
    passengerName: passenger.name || "Пассажир",
    tariffName: tariffName ?? order.tariffId,
    };
  });
}
