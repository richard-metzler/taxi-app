import "server-only";
import { lt } from "drizzle-orm";
import { db } from "@/db";
import { authAttempts, fareEstimates, sessions } from "@/db/schema";

/** Периодичность фоновой очистки: не чаще раза в 6 часов на процесс. */
const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Окна попыток входа старше суток уже бесполезны — удаляем. */
const AUTH_ATTEMPTS_TTL_MS = 24 * 60 * 60 * 1000;

let lastRunAt = 0;

/**
 * Удаляет истёкшие сессии, просроченные оценки стоимости и старые записи
 * auth_attempts: без очистки они копятся бесконечно (order_events не трогаем —
 * они нужны для истории и удаляются каскадом вместе с заказом/пользователем).
 * Вызывается фоном из resolveSession — результат не ждём, сбой очистки не должен
 * ломать авторизацию; в serverless задача best-effort и может не завершиться
 * до заморозки инстанса, поэтому интервал щедрый.
 */
export function scheduleExpiredCleanup(): void {
  const now = Date.now();
  if (now - lastRunAt < CLEANUP_INTERVAL_MS) return;
  lastRunAt = now;
  void (async () => {
    try {
      await db.delete(sessions).where(lt(sessions.expiresAt, new Date(now)));
      await db.delete(fareEstimates).where(lt(fareEstimates.expiresAt, new Date(now)));
      await db.delete(authAttempts).where(lt(authAttempts.windowStartedAt, new Date(now - AUTH_ATTEMPTS_TTL_MS)));
    } catch (error) {
      console.error("[cleanup] Не удалось удалить истёкшие записи:", error);
    }
  })();
}
