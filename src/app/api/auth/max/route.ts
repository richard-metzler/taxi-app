import { AppError } from "@/core/errors";
import { authErrorResponse, authResponse, readAuthBody } from "@/server/auth-response";
import { signInWithMax } from "@/server/auth";
import { validateMaxInitData } from "@/server/max-init-data";

/** POST /api/auth/max — вход через мини-приложение MAX с проверкой подписи initData. */
export async function POST(req: Request) {
  try {
    const body = await readAuthBody(req);
    const initData = typeof body.initData === "string" ? body.initData : "";
    // Некорректный формат — это ошибка клиента (401), а не отсутствие настроек сервера (503).
    if (!initData || !/hash=/.test(initData)) {
      throw new AppError("invalid_init_data", "Не удалось подтвердить данные MAX", 401);
    }
    // Роль передаётся только при явном выборе. Без неё тихий вход сохраняет
    // текущую роль учётной записи.
    const role = body.role === "driver" || body.role === "passenger" ? body.role : undefined;
    // Приоритет — имя из проверенной подписи initData. Поле name из тела — только
    // безопасный запасной вариант для онбординга, если в подписи имени нет;
    // сервер очищает и ограничивает его длину.
    const verified = validateMaxInitData(initData, process.env.MAX_BOT_TOKEN ?? "");
    const fallbackName = typeof body.name === "string" ? body.name : undefined;
    const result = await signInWithMax(verified.userId, role, verified.name || fallbackName);
    return authResponse(req, result, 200);
  } catch (error) {
    return authErrorResponse(error);
  }
}
