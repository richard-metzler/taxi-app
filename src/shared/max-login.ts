/**
 * Управление тихим входом через MAX.
 *
 * Тихий вход выполняется при запуске приложения, если сессии ещё нет: подписанный
 * `initData` от MAX уже подтверждает личность, поэтому повторно вводить имя не нужно.
 * Явный выход или смена роли отключают тихий вход, чтобы приложение не входило обратно
 * само; выбор роли или ручной вход снова его включают.
 *
 * Ключ версионирован: старый флаг `max_auto_login_disabled`, оставшийся от прошлых
 * сборок, не должен навсегда блокировать тихий вход.
 */
const MAX_AUTO_LOGIN_KEY = "max_auto_login_disabled_v2";

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage;
    const probe = "__taxi_probe__";
    value.setItem(probe, "1");
    value.removeItem(probe);
    return value;
  } catch {
    return null;
  }
}

/** Разрешён ли тихий вход. Если хранилище недоступно — считаем, что разрешён. */
export function isMaxAutoLoginDisabled(): boolean {
  return storage()?.getItem(MAX_AUTO_LOGIN_KEY) === "true";
}

/** Запретить тихий вход (явный выход или смена роли). */
export function disableMaxAutoLogin(): void {
  try {
    storage()?.setItem(MAX_AUTO_LOGIN_KEY, "true");
  } catch {
    // Хранилище недоступно — ограничение не сохранится между перезагрузками.
  }
}

/** Снова разрешить тихий вход (выбор роли или ручной вход). */
export function enableMaxAutoLogin(): void {
  try {
    storage()?.removeItem(MAX_AUTO_LOGIN_KEY);
  } catch {
    // Хранилище недоступно.
  }
}
