"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, ApiError, getLoginEpoch, UNAUTHORIZED_EVENT } from "./api";
import { isAppRole, setStoredRole } from "./role";
import { disableMaxAutoLogin } from "./max-login";
import type { UserProfile } from "./types";

type Toast = { id: string; title: string; body: string; orderId?: string };

type SessionContextValue = {
  user: UserProfile | null;
  loading: boolean;
  /** Завершение входа: экран входа скрывается, пользователь остаётся на той же странице. */
  completeSignIn: (u: UserProfile) => void;
  /** Обновление профиля (имя, навигатор). */
  setUser: (u: UserProfile) => void;
  refresh: () => Promise<void>;
  /** Выход. По умолчанию ведёт на онбординг без тихого входа; `to` задаёт другой адрес (например, "/?switch=true" для смены роли). */
  signOut: (options?: { to?: string }) => Promise<void>;
  /** Идёт клиентский переход после выхода — AuthGate не должен перехватывать его адресом "/". */
  redirectingAfterSignOut: boolean;
  notify: (title: string, body: string) => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Провайдер сессии и уведомлений.
 * Восстанавливает сессию с сервера и опрашивает события заказов для in-app уведомлений
 * (в веб-версии заменяет push через FCM).
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [signOutDestination, setSignOutDestination] = useState<string | null>(null);
  const sinceRef = useRef<string | null>(null);
  const userRef = useRef<UserProfile | null>(null);
  const toastTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const router = useRouter();
  const pathname = usePathname();

  userRef.current = user;

  const notify = useCallback((title: string, body: string, orderId?: string) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, title, body, orderId }]);
    const timer = setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
    toastTimersRef.current.push(timer);
  }, []);

  // Очищаем таймеры тостов при размонтировании провайдера
  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  /**
   * Восстановление сессии. Без сети вход не сбрасывается — попытка повторяется.
   * Результат игнорируется, если за время запроса пользователь успел войти заново.
   */
  const refresh = useCallback(async () => {
    const epoch = getLoginEpoch();
    const MAX_NETWORK_RETRIES = 10; // ~30 с ожидания сети, затем показываем интерфейс
    let retries = 0;
    for (;;) {
      try {
        const { user } = await api.auth.me();
        if (getLoginEpoch() === epoch) setUserState(user);
        break;
      } catch (err) {
        if (err instanceof ApiError && (err.code === "offline" || err.code === "network") && retries < MAX_NETWORK_RETRIES) {
          retries++;
          await sleep(3000);
          if (getLoginEpoch() !== epoch) break;
          continue;
        }
        // Если сеть так и не появилась — НЕ разлогиниваем, просто снимаем loading,
        // чтобы пользователь увидел интерфейс (OfflineBanner уже показан).
        if (err instanceof ApiError && (err.code === "offline" || err.code === "network")) {
          console.warn("Сеть недоступна, сессия не проверена");
        } else if (err instanceof ApiError && err.status && err.status >= 500) {
          // Если сервер вернул 500-ю ошибку, НЕ разлогиниваем пользователя
          console.error("Ошибка сервера при проверке сессии:", err);
        } else if (getLoginEpoch() === epoch) {
          setUserState(null);
        }
        break;
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // setState в refresh происходит после await, вызов идёт через промис-колбэк.
    void Promise.resolve().then(refresh);
  }, [refresh]);

  // Сервер ответил 401: сессия недействительна — экран входа появится на текущей странице.
  useEffect(() => {
    const onUnauthorized = () => {
      if (!userRef.current) return;
      setUserState(null);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  // Роль учётной записи запоминается на устройстве: при следующем запуске выбирать её не нужно.
  useEffect(() => {
    if (user && isAppRole(user.role)) setStoredRole(user.role);
  }, [user]);

  // Опрос событий заказов для уведомлений (только у пассажира)
  useEffect(() => {
    if (!user || user.role !== "passenger") return;
    // Сбрасываем курсор при смене пользователя, иначе события нового аккаунта
    // отфильтруются по времени старого.
    sinceRef.current = null;
    let cancelled = false;
    const tick = async () => {
      try {
        const { items, now } = await api.orders.events(sinceRef.current);
        if (cancelled) return;
        sinceRef.current = now;
        items.forEach((e) => notify(e.title, e.body, e.orderId));
      } catch {
        /* сеть недоступна — повторим позже */
      }
    };
    void tick();
    const timer = setInterval(tick, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [user, notify]);

  // Переход после выхода состоялся — снимаем защиту, чтобы AuthGate снова работал как обычно.
  useEffect(() => {
    if (!signOutDestination) return;
    const targetPath = signOutDestination.split("?")[0] || "/";
    if (pathname === targetPath) {
      void Promise.resolve().then(() => setSignOutDestination(null));
    }
  }, [pathname, signOutDestination]);

  const completeSignIn = useCallback((u: UserProfile) => {
    setUserState(u);
    setLoading(false);
  }, []);

  const setUser = useCallback((u: UserProfile) => setUserState(u), []);

  const signOut = useCallback(
    async (options?: { to?: string }) => {
      // Явный выход не должен сразу завершаться тихим входом через MAX.
      disableMaxAutoLogin();
      const destination = options?.to ?? "/?loggedOut=1";
      try {
        await api.auth.logout();
      } finally {
        // Фиксируем назначение выхода до сброса пользователя: иначе AuthGate на
        // защищённой странице успевает перенаправить на "/" и теряет ?switch=true.
        setSignOutDestination(destination);
        setUserState(null);
        // После выхода показываем онбординг, а не раздел роли: без сессии он всё равно
        // недоступен. `loggedOut` переживает перезагрузку, даже если хранилище заблокировано.
        // К выбору роли ведёт только явная смена роли.
        router.replace(destination);
      }
    },
    [router],
  );

  return (
    <SessionContext.Provider
      value={{
        user,
        loading,
        completeSignIn,
        setUser,
        refresh,
        signOut,
        redirectingAfterSignOut: signOutDestination !== null,
        notify,
      }}
    >
      {children}
      <div className="pointer-events-none fixed top-3 left-0 right-0 z-[3000] flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <button
            key={t.id}
            onClick={() => t.orderId && router.push(`/orders/${t.orderId}`)}
            className="neo toast-in pointer-events-auto w-full max-w-md px-4 py-3 text-left"
          >
            <div className="text-sm font-bold">{t.title}</div>
            <div className="text-sm text-muted">{t.body}</div>
          </button>
        ))}
      </div>
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession должен использоваться внутри SessionProvider");
  return ctx;
}

/**
 * Пользователь на экранах пассажира. Эти экраны рендерятся внутри AuthGate,
 * поэтому перенаправлений нет: без сессии на месте страницы показывается вход.
 */
export function useRequireAuth(): { user: UserProfile | null; loading: boolean } {
  const { user, loading } = useSession();
  return { user, loading };
}
