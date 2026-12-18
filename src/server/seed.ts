import "server-only";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { driverLocations, drivers, serviceZones, tariffZones, tariffs, vehicles } from "@/db/schema";
import { newId } from "./ids";

const DRIVERS_HOME = { latitude: 56.4846, longitude: 84.9476 };

const TARIFF_IDS = ["econom", "comfort", "business"] as const;

const TARIFFS = [
  {
    id: "econom",
    version: 1,
    name: "Эконом",
    description: "Поездки по городу и области",
    icon: "🚕",
    sortOrder: 1,
    isActive: true,
    baseFare: 8900,
    perKm: 1400,
    perMinute: 500,
    minimumFare: 14900,
  },
  {
    id: "comfort",
    version: 1,
    name: "Комфорт",
    description: "Более просторные автомобили",
    icon: "🚙",
    sortOrder: 2,
    isActive: true,
    baseFare: 12900,
    perKm: 1900,
    perMinute: 650,
    minimumFare: 19900,
  },
  {
    id: "business",
    version: 1,
    name: "Бизнес",
    description: "Автомобили премиум-класса",
    icon: "🚘",
    sortOrder: 3,
    isActive: true,
    baseFare: 19900,
    perKm: 2800,
    perMinute: 900,
    minimumFare: 29900,
  },
];

const ZONES: { id: string; name: string; lat: number; lng: number; radiusKm: number }[] = [
  // 60 км — городская зона. Всё, что дальше, но не дальше SUBURBAN_RANGE_KM от границы,
  // обслуживается как пригород и без премиальных тарифов.
  { id: "tomsk", name: "Томск", lat: 56.4846, lng: 84.9476, radiusKm: 60 },
];
/** Старое ошибочное значение радиуса из первой версии сидинга. */
const LEGACY_TOMSK_RADIUS_KM = 200;

let seeded = false;
/** Мьютекс: параллельные первые запросы ждут одного и того же сидинга, не создавая дубликаты. */
let seedingPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seeded) return;
  if (seedingPromise) return seedingPromise;

  seedingPromise = doSeed();
  try {
    await seedingPromise;
    seeded = true;
  } catch (err) {
    // При ошибке сбрасываем promise, чтобы следующая попытка могла повторить сидинг.
    seedingPromise = null;
    throw err;
  }
}

async function doSeed(): Promise<void> {
  const [{ value: tariffCount }] = await db.select({ value: count() }).from(tariffs);
  if (Number(tariffCount) === 0) {
    // onConflictDoNothing защищает от гонки между инстансами/serverless-функциями.
    await db.insert(tariffs).values(TARIFFS.map((tariff) => ({ ...tariff, updatedAt: new Date() }))).onConflictDoNothing();
  }

  const [{ value: zoneCount }] = await db.select({ value: count() }).from(serviceZones);
  if (Number(zoneCount) === 0) {
    await db.insert(serviceZones).values(
      ZONES.map((z, i) => ({
        id: z.id,
        name: z.name,
        latitude: z.lat,
        longitude: z.lng,
        radiusKm: z.radiusKm,
        isActive: true,
        sortOrder: i + 1,
      })),
    ).onConflictDoNothing();
  } else {
    // Мягко исправляем только известное старое значение сидинга, не трогая ручные настройки:
    // с радиусом 200 км пригород ошибочно считался городом и получал тариф «Бизнес».
    await db
      .update(serviceZones)
      .set({ radiusKm: 60 })
      .where(and(eq(serviceZones.id, "tomsk"), eq(serviceZones.radiusKm, LEGACY_TOMSK_RADIUS_KM)));
  }

  // Все классы тарифов доступны в зоне Томск.
  const [{ value: linkCount }] = await db.select({ value: count() }).from(tariffZones);
  if (Number(linkCount) === 0) {
    const links = TARIFF_IDS.flatMap((tariffId) => ZONES.map((z) => ({ tariffId, zoneId: z.id })));
    await db.insert(tariffZones).values(links).onConflictDoNothing();
  }

  const [{ value: driverCount }] = await db.select({ value: count() }).from(drivers);
  if (Number(driverCount) === 0) {
    const demoDrivers = [
      { name: "Алексей Смирнов", rating: 4.9, brand: "Lada", model: "Vesta", color: "Белый", plate: "А123ВС70", tariffId: "econom" },
      { name: "Дмитрий Козлов", rating: 4.8, brand: "Kia", model: "Rio", color: "Серый", plate: "Е456КХ70", tariffId: "econom" },
      { name: "Сергей Иванов", rating: 4.9, brand: "Skoda", model: "Octavia", color: "Чёрный", plate: "М789ОР70", tariffId: "comfort" },
      { name: "Андрей Петров", rating: 5.0, brand: "Toyota", model: "Camry", color: "Серебристый", plate: "Т321УН70", tariffId: "comfort" },
      { name: "Игорь Волков", rating: 5.0, brand: "Mercedes-Benz", model: "E-класс", color: "Чёрный", plate: "В001ОС70", tariffId: "business" },
    ];
    for (const d of demoDrivers) {
      const driverId = newId();
      await db.insert(drivers).values({
        id: driverId,
        name: d.name,
        rating: d.rating,
        isSimulated: true,
        isOnline: false,
        isBusy: false,
        photoUrl: null,
        userId: null,
        createdAt: new Date(),
      });
      await db.insert(vehicles).values({
        id: newId(),
        driverId,
        brand: d.brand,
        model: d.model,
        color: d.color,
        plate: d.plate,
        tariffId: d.tariffId,
      });
      await db.insert(driverLocations).values({
        driverId,
        latitude: DRIVERS_HOME.latitude + (Math.random() - 0.5) * 0.02,
        longitude: DRIVERS_HOME.longitude + (Math.random() - 0.5) * 0.04,
        heading: 0,
        updatedAt: new Date(),
      });
    }
  }
}
