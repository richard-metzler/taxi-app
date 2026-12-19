"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/shared/session";
import { setSessionToken } from "@/shared/api";
import { homePathForRole, isAppRole } from "@/shared/role";
import { enableMaxAutoLogin, isMaxAutoLoginDisabled } from "@/shared/max-login";
import { Spinner } from "@/core/widgets/ui";
import { SplashScreen } from "@/core/widgets/SplashScreen";
import { BrandMark } from "@/core/widgets/BrandMark";
import { GlassCard, TuberBackdrop } from "@/core/widgets/TuberUI";
import { RoleSelect } from "@/features/authentication/RoleSelect";
import type { UserProfile } from "@/shared/types";

/** Минимальный интерфейс MAX Bridge: unsafe-данные — только для подсказок в интерфейсе. */
type MaxWebApp = {
  initData?: string;
  initDataUnsafe?: { user?: { id?: number | string; first_name?: string; last_name?: string } };
};
function getWebApp(): MaxWebApp | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { WebApp?: MaxWebApp }).WebApp;
}

/**
 * Подписанный initData из MAX: сначала из SDK, затем из запасных источников.
 * SDK кладёт его в sessionStorage и читает из хэша URL, поэтому вход не должен
 * зависеть от того, успел ли загрузиться внешний скрипт и доступно ли хранилище.
 */
function readMaxInitData(): string | null {
  try {
    const fromSdk = getWebApp()?.initData;
    if (fromSdk) return fromSdk;
  } catch {
    // SDK мог не инициализироваться — пробуем запасные источники.
  }

  try {
    const stored = window.sessionStorage.getItem("WebAppData");
    if (stored) return stored;
  } catch {
    // Хранилище недоступно — пробуем хэш.
  }

  const parseHash = (hash: string): string | null => {
    try {
      return new URLSearchParams(hash.replace(/^#/, "")).get("WebAppData");
    } catch {
      return null;
    }
  };

  try {
    const fromLocation = parseHash(window.location.hash);
    if (fromLocation) return fromLocation;
    const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (entry?.name) {
      const fromEntry = parseHash(new URL(entry.name).hash);
      if (fromEntry) return fromEntry;
    }
  } catch {
    // Нет доступа к history API.
  }
  return null;
}

/** MAX SDK инициализирует WebApp не мгновенно — ждём подписанный initData. */
function waitForInitData(timeoutMs = 3000): Promise<string | null> {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const check = () => {
      const initData = readMaxInitData();
      if (initData) return resolve(initData);
      if (Date.now() - startedAt >= timeoutMs) return resolve(null);
      setTimeout(check, 100);
    };
    check();
  });
}

type MaxAuthResponse = {
  user?: UserProfile;
  token?: string;
  error?: { code?: string; message?: string };
};

export default function LandingPage() {
  const router = useRouter();
  const { user, loading, completeSignIn } = useSession();
  const [isSwitching, setIsSwitching] = useState(false);
  const [loggedOut, setLoggedOut] = useState(false);
  const [switchChecked, setSwitchChecked] = useState(false);
  const [restoring, setRestoring] = useState(true);

  // Состояния для онбординга
  const [name, setName] = useState("");
  const [nameHint, setNameHint] = useState("");
  const [idHint, setIdHint] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [autoLoginError, setAutoLoginError] = useState("");
  const autoLoginStarted = useRef(false);

  // Проверяем, пришли ли мы на страницу для смены роли
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const switching = params.get("switch") === "true";
    const leftAccount = params.get("loggedOut") === "1";
    // setState после await — чтобы не вызывать каскадные рендеры прямо в эффекте.
    void Promise.resolve().then(() => {
      setIsSwitching(switching);
      setLoggedOut(leftAccount);
      setSwitchChecked(true);
    });
  }, []);

  // Имя и ID из initDataUnsafe показываем как подсказку; на сервер уйдёт подписанный initData.
  useEffect(() => {
    const unsafeUser = getWebApp()?.initDataUnsafe?.user;
    if (!unsafeUser) return;
    void Promise.resolve().then(() => {
      if (unsafeUser.first_name) {
        setNameHint(String(unsafeUser.first_name));
        setName((current) => current || String(unsafeUser.first_name));
      }
      if (unsafeUser.id !== undefined) setIdHint(String(unsafeUser.id));
    });
  }, []);

  /**
   * Запуск приложения:
   * 1. Сессия уже есть — сразу в раздел роли.
   * 2. Явная смена роли — показываем выбор роли.
   * 3. Сессии нет — тихий вход по подписанному initData от MAX (без повторного ввода имени).
   * 4. MAX недоступен, вход отключён после выхода или адрес содержит `loggedOut` — онбординг.
   * Все переходы клиентские: полная перезагрузка стёрла бы сессию из памяти,
   * если браузер блокирует localStorage.
   */
  useEffect(() => {
    if (loading || !switchChecked) return;

    if (isSwitching) {
      void Promise.resolve().then(() => setRestoring(false));
      return;
    }

    if (user) {
      router.replace(homePathForRole(isAppRole(user.role) ? user.role : "passenger"));
      return;
    }

    if (autoLoginStarted.current) return;
    autoLoginStarted.current = true;

    if (isMaxAutoLoginDisabled() || loggedOut) {
      void Promise.resolve().then(() => setRestoring(false));
      return;
    }

    let cancelled = false;
    void (async () => {
      const initData = await waitForInitData();
      if (cancelled) return;
      if (!initData) {
        setRestoring(false);
        return;
      }
      try {
        const res = await fetch("/api/auth/max", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // Роль не передаём: сервер сохранит текущую роль учётной записи.
          body: JSON.stringify({ initData }),
        });
        const data = (await res.json().catch(() => ({}))) as MaxAuthResponse;
        if (cancelled) return;
        if (!res.ok || !data.user) {
          // Причина видна на экране онбординга — иначе сбой тихого входа неотличим
          // от обычного запуска вне MAX.
          console.warn("[max-login] тихий вход не удался:", data.error?.code ?? res.status, data.error?.message ?? "");
          setAutoLoginError(data.error?.message || "Не удалось войти автоматически. Попробуйте ещё раз.");
          setRestoring(false);
          return;
        }
        // Cookie может быть срезана прокси превью — сессия должна выжить через тело RPC.
        if (typeof data.token === "string") setSessionToken(data.token);
        completeSignIn(data.user);
        router.replace(homePathForRole(isAppRole(data.user.role) ? data.user.role : "passenger"));
      } catch {
        if (!cancelled) {
          console.warn("[max-login] тихий вход не удался: ошибка сети");
          setAutoLoginError("Не удалось связаться с сервером. Попробуйте ещё раз.");
          setRestoring(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loading, switchChecked, user, isSwitching, loggedOut, completeSignIn, router]);

  // Обработка онбординга (ввод имени)
  const handleOnboard = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!name.trim()) return;
    setIsSubmitting(true);
    setError("");

    try {
      const initData = readMaxInitData();
      if (!initData) throw new Error("Откройте приложение через MAX, чтобы продолжить");

      const res = await fetch("/api/auth/max", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Роль не передаём: сервер сохранит роль существующей учётной записи,
        // а новую создаст пассажиром.
        body: JSON.stringify({ initData, name: name.trim() }),
      });

      const data = (await res.json().catch(() => ({}))) as MaxAuthResponse;
      if (!res.ok || !data.user) {
        throw new Error(data.error?.message || "Ошибка сохранения. Попробуйте ещё раз.");
      }
      // Cookie может быть срезана прокси превью — сессия должна выжить через тело RPC.
      if (typeof data.token === "string") setSessionToken(data.token);
      // Ручной вход снова разрешает тихий вход при следующих запусках.
      enableMaxAutoLogin();
      completeSignIn(data.user);
      router.replace(homePathForRole(isAppRole(data.user.role) ? data.user.role : "passenger"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка сохранения");
      setIsSubmitting(false);
    }
  };

  // Выбор роли уже выполнил вход через MAX; обновляем сессию и переходим в раздел.
  const handleSwitchRole = (role: "passenger" | "driver", signedIn: UserProfile) => {
    completeSignIn(signedIn);
    router.replace(role === "passenger" ? "/home" : "/driver");
  };

  // Пока проверяется сессия или выполняется тихий вход — стартовый экран с логотипом.
  if (loading || !switchChecked || restoring || (user && !isSwitching)) {
    return <SplashScreen />;
  }

  // Экран выбора роли (только если нажали "Сменить роль")
  if (isSwitching) {
    return <RoleSelect onChoose={handleSwitchRole} />;
  }

  // Онбординг (если пользователя нет в базе)
  return (
    <main className="relative flex min-h-dvh w-full flex-col overflow-hidden bg-[#F2F3F5] text-ink">
      <TuberBackdrop />

      <div className="relative z-10 flex flex-1 flex-col px-6 pb-14 pt-12">
        {/* Крупный логотип «рядом» */}
        <div className="flex flex-col items-center">
          <BrandMark className="h-20 w-20 drop-shadow-[0_8px_18px_rgba(20,21,23,0.12)]" />
          <h1 className="mt-2 text-[46px] font-black leading-none tracking-tight">рядом</h1>
          <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.28em] text-[#21201F]">
            такси на связи
          </p>
        </div>

        <GlassCard className="mt-10 p-6">
          <span className="inline-flex h-1.5 w-10 rounded-full bg-[#FFDB4D]" aria-hidden="true" />
          <h2 className="mt-4 text-[26px] font-bold leading-tight">Давай знакомиться</h2>
          <p className="mt-2 text-sm leading-snug text-muted">
            Как тебя зовут? Это имя будут видеть водители.
          </p>
          {autoLoginError ? (
            <p className="mt-3 rounded-xl border border-[#D93025]/20 bg-[#FDECEA] px-3 py-2 text-xs font-semibold text-[#B3261E]" role="status">
              Автовход не сработал: {autoLoginError}
            </p>
          ) : null}
          {idHint ? <p className="mt-2 text-xs font-medium text-[#21201F]">MAX ID: {idHint}</p> : null}

          <form onSubmit={handleOnboard} className="mt-6 flex flex-col gap-4">
            {error ? (
              <div className="rounded-2xl border border-[#D93025]/20 bg-[#FDECEA] px-4 py-3 text-sm text-[#B3261E]" role="alert">
                {error}
              </div>
            ) : null}
            <input
              type="text"
              placeholder={nameHint ? `Например: ${nameHint}` : "Ваше имя"}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); handleOnboard(); }
              }}
              aria-label="Ваше имя"
              className="w-full rounded-2xl border border-black/[0.08] bg-[#F7F7F8] px-4 py-4 text-center text-lg text-ink outline-none transition placeholder:text-[#9B9B9B] focus:border-[#F2C200] focus:bg-white focus:ring-2 focus:ring-[#FFDB4D]/30"
            />
            <button
              type="button"
              onClick={() => handleOnboard()}
              disabled={isSubmitting}
              className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#FFDB4D] px-5 py-4 text-base font-bold text-[#21201F] shadow-[0_4px_12px_rgba(20,21,23,0.10)] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? <Spinner className="h-5 w-5" /> : null}
              Продолжить
            </button>
          </form>
        </GlassCard>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-center text-sm">
          <Link href="/login" className="font-bold text-[#21201F] underline underline-offset-4">
            Войти по телефону и паролю
          </Link>
          <span className="text-[#C7C7CC]" aria-hidden="true">·</span>
          <Link href="/login?role=driver" className="font-bold text-[#21201F] underline underline-offset-4">
            Я водитель
          </Link>
        </div>

        <p className="mt-auto pt-8 text-center text-xs leading-snug text-muted">
          Продолжая, вы соглашаетесь с правилами сервиса
        </p>
      </div>
    </main>
  );
}
