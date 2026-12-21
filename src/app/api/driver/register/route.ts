import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import nodemailer from "nodemailer";
import { AppError, handleApiError } from "@/core/errors";
import { db } from "@/db";
import { drivers, tariffs, userRoles, users, vehicles } from "@/db/schema";
import { validateVehicle } from "@/core/vehicle";
import { getCurrentUser } from "@/server/auth";
import { newId } from "@/server/ids";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

/** Поддерживаемые MIME-типы и их магические байты (file signatures). */
const ALLOWED_MIME_TYPES = {
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "image/webp": [0x52, 0x49, 0x46, 0x46], // RIFF header, further check needed
} as const;

function detectMimeType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  )
    return "image/png";
  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer.length >= 12 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  )
    return "image/webp";
  return null;
}

/** Общая проверка размера и сигнатуры файла для JSON/base64 и multipart. */
function ensureAllowedPhoto(buffer: Buffer): Buffer {
  if (!buffer.length || buffer.length > MAX_PHOTO_BYTES) {
    throw new AppError("invalid_photo", "Фотография слишком большая или повреждена", 400);
  }
  const mime = detectMimeType(buffer);
  if (!mime || !(mime in ALLOWED_MIME_TYPES)) {
    throw new AppError("invalid_photo", "Неподдерживаемый формат изображения. Используйте JPEG, PNG или WebP", 400);
  }
  return buffer;
}

/** data URL или чистый base64 → Buffer для вложения в письмо модератору. */
function decodePhoto(value: unknown): Buffer | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const comma = value.indexOf(",");
  const raw = comma >= 0 && value.slice(0, comma).startsWith("data:") ? value.slice(comma + 1) : value;
  const base64 = raw.replace(/\s/g, "");
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new AppError("invalid_photo", "Не удалось прочитать фотографию", 400);
  }
  return ensureAllowedPhoto(Buffer.from(base64, "base64"));
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new AppError("unauthorized", "Не авторизован", 401);

    const contentType = req.headers.get("content-type") ?? "";
    let body: Record<string, unknown>;
    let selfieBuffer: Buffer | null = null;
    let licenseBuffer: Buffer | null = null;

    if (contentType.includes("multipart/form-data")) {
      // Обратная совместимость со старой формой: поля + File вместо base64.
      const form = await req.formData();
      body = {};
      for (const key of ["name", "phone", "password", "carModel", "plate", "color", "vehicle"]) {
        const value = form.get(key);
        if (typeof value === "string") body[key] = value;
      }
      const selfie = form.get("selfie");
      const license = form.get("licensePhoto") ?? form.get("license");
      if (selfie instanceof File) selfieBuffer = Buffer.from(await selfie.arrayBuffer());
      if (license instanceof File) licenseBuffer = Buffer.from(await license.arrayBuffer());
      if (selfieBuffer) selfieBuffer = ensureAllowedPhoto(selfieBuffer);
      if (licenseBuffer) licenseBuffer = ensureAllowedPhoto(licenseBuffer);
    } else {
      let parsed: unknown;
      try {
        parsed = await req.json();
      } catch {
        throw new AppError("bad_request", "Некорректный запрос", 400);
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new AppError("bad_request", "Некорректный запрос", 400);
      }
      body = parsed as Record<string, unknown>;
      selfieBuffer = decodePhoto(body.selfieBase64);
      licenseBuffer = decodePhoto(body.licenseBase64);
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) throw new AppError("validation", "Укажите имя водителя", 422);
    if (!selfieBuffer || !licenseBuffer) throw new AppError("validation", "Прикрепите селфи и фото прав", 422);

    // Класс авто лежит в vehicle.class; normalizePlate/isValidPlate вызывает validateVehicle.
    const rawVehicle = body.vehicle && typeof body.vehicle === "object" && !Array.isArray(body.vehicle)
      ? { ...(body.vehicle as Record<string, unknown>), tariffId: (body.vehicle as Record<string, unknown>).class }
      : {
          brand: "Авто",
          model: typeof body.carModel === "string" ? body.carModel : "",
          color: typeof body.color === "string" ? body.color : "",
          plate: typeof body.plate === "string" ? body.plate : "",
          class: "econom",
        };
    const checked = validateVehicle(rawVehicle);
    if (!checked.ok) throw new AppError("validation", checked.error, 422);
    const vehicleData = checked.value;

    // Тариф берём по классу из анкеты; если его нет или он отключён — первый активный тариф.
    const [matchedTariff] = await db
      .select()
      .from(tariffs)
      .where(and(eq(tariffs.id, vehicleData.tariffId), eq(tariffs.isActive, true)))
      .limit(1);
    let tariffId = matchedTariff?.id;
    if (!tariffId) {
      const [firstActive] = await db
        .select()
        .from(tariffs)
        .where(eq(tariffs.isActive, true))
        .orderBy(tariffs.sortOrder)
        .limit(1);
      tariffId = firstActive?.id;
    }
    if (!tariffId) throw new AppError("tariffs_not_configured", "Не настроены тарифы", 503);

    // Роль, профиль водителя и автомобиль сохраняем одной транзакцией: при сбое
    // не остаётся пользователя-водителя без анкеты или автомобиля без владельца.
    await db.transaction(async (tx) => {
      const now = new Date();
      await tx.update(users).set({ role: "driver", updatedAt: now }).where(eq(users.id, user.id));
      await tx.insert(userRoles).values({ userId: user.id, role: "driver" }).onConflictDoNothing();

      let [driver] = await tx.select().from(drivers).where(eq(drivers.userId, user.id));
      if (!driver) {
        [driver] = await tx
          .insert(drivers)
          .values({
            id: newId(),
            userId: user.id,
            name,
            photoUrl: null,
            isOnline: false,
            isBusy: false,
            isApproved: false,
            isSimulated: false,
            rating: 5,
            createdAt: now,
          })
          .returning();
      } else {
        // Активный заказ нельзя прерывать повторной подачей анкеты: водителя нельзя
        // снимать с линии и отправлять на модерацию посреди поездки.
        if (driver.isBusy) {
          throw new AppError(
            "driver_busy",
            "Нельзя обновить анкету во время активного заказа — завершите поездку и повторите.",
            409,
          );
        }
        // Повторная подача анкеты снова уходит на модерацию.
        await tx.update(drivers).set({ name, isApproved: false, isOnline: false }).where(eq(drivers.id, driver.id));
      }

      const [vehicle] = await tx.select().from(vehicles).where(eq(vehicles.driverId, driver.id));
      if (!vehicle) {
        await tx.insert(vehicles).values({
          id: newId(),
          driverId: driver.id,
          brand: vehicleData.brand,
          model: vehicleData.model,
          color: vehicleData.color,
          plate: vehicleData.plate,
          tariffId,
        });
      } else {
        await tx
          .update(vehicles)
          .set({
            brand: vehicleData.brand,
            model: vehicleData.model,
            color: vehicleData.color,
            plate: vehicleData.plate,
            tariffId,
          })
          .where(eq(vehicles.id, vehicle.id));
      }
    });
    user.role = "driver";

    // Отправляем email в фоне, не блокируя ответ клиенту.
    const sendEmailAsync = async () => {
      if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
        console.warn("[moderation] SMTP credentials not set. Email skipped.");
        return;
      }
      try {
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 465),
          secure: true,
          auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
          connectionTimeout: 10000,
        });
        // Санитизация пользовательских данных для предотвращения email header injection
        const sanitize = (s: string) => s.replace(/[\r\n]/g, " ").slice(0, 200);
        const phone = user.phone;
        const safeName = sanitize(name);
        const safePhone = sanitize(phone);
        const safeBrand = sanitize(vehicleData.brand);
        const safeModel = sanitize(vehicleData.model);
        const safeColor = sanitize(vehicleData.color);
        const safePlate = sanitize(vehicleData.plate);
        const safeMaxId = sanitize(user.phone.replace("max_", ""));
        await transporter.sendMail({
          from: `"Такси Рядом" <${process.env.SMTP_USER}>`,
          to: "taxi_r9dom@mail.ru",
          subject: `Новый водитель на модерацию: ${safeName}`,
          text: `Водитель: ${safeName}\nТелефон: ${safePhone}\nАвто: ${safeBrand} ${safeModel}, ${safeColor}, ${safePlate}\nMAX ID: ${safeMaxId}`,
          attachments: [
            { filename: `selfie_${safeName}.jpg`, content: selfieBuffer },
            { filename: `license_${safeName}.jpg`, content: licenseBuffer },
          ],
        });
        console.log(`[moderation] Email sent for driver ${safeName}`);
      } catch (err) {
        console.error("[moderation] Email failed:", err instanceof Error ? err.message : "unknown");
      }
    };
    void sendEmailAsync();

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
