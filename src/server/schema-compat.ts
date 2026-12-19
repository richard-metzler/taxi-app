import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

let schemaReady: Promise<void> | null = null;

/**
 * Идемпотентно доводит схему уже развёрнутой БД до текущего кода.
 * Нужна для колонок, добавленных после первичной настройки production-базы
 * (Layero не запускает миграции при пересборке).
 */
export function ensureSchemaCompat(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await db.execute(
        sql`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "passenger_exiting_at" timestamp with time zone`,
      );
    })().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}
