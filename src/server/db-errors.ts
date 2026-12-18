/**
 * Drizzle оборачивает ошибки драйвера PostgreSQL, поэтому код ошибки может
 * находиться как в самом объекте, так и в цепочке `cause`.
 */
export function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
    if ((current as { code?: unknown }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
