"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/core/widgets/BrandMark";
import { ErrorBanner } from "@/core/widgets/ui";
import { GlassCard, TaxiArt, TuberBackdrop } from "@/core/widgets/TuberUI";
import { api, ApiError, setSessionToken } from "@/shared/api";
import { useSession } from "@/shared/session";
import type { AppRole } from "@/shared/role";
import type { UserProfile } from "@/shared/types";
import { enableMaxAutoLogin } from "@/shared/max-login";
import { Icon } from "@/core/widgets/icons";

/** Минимальный интерфейс MAX Bridge: unsafe-данные — только для подсказок в интерфейсе. */
type MaxWebApp = {
  initData?: string;
  initDataUnsafe?: { user?: { id?: number | string; first_name?: string; last_name?: string } };
};
function getWebApp(): MaxWebApp | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { WebApp?: MaxWebApp }).WebApp;
}

/** Подписанный initData из MAX: SDK, sessionStorage и хэш адреса запуска. */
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
    // Хранилище недоступно.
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

const OPTIONS: { role: AppRole; icon: "user" | "taxi"; title: string; text: string }[] = [
  { role: "passenger", icon: "user", title: "Я пассажир", text: "Заказать поездку по городу" },
  { role: "driver", icon: "taxi", title: "Я водитель", text: "Принимать заказы и возить пассажиров" },
];

/** Промис загрузки MAX SDK общий на модуль: параллельные вызовы не добавляют второй <script>. */
let webAppScriptPromise: Promise<void> | null = null;

function loadWebAppScript(): Promise<void> {
  if (!webAppScriptPromise) {
    webAppScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      const timer = setTimeout(() => {
        script.remove();
        reject(new Error("MAX SDK не загрузился"));
      }, 1500);
      script.src = "https://st.max.ru/js/max-web-app.js";
      script.integrity = "sha384-DBHJBcpeTCUuptwLqB8FuQxMBBXDafKtyM/kOg+3PkHhCDtMaCcbpNliwOqgCjoA";
      script.crossOrigin = "anonymous";
      script.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      script.onerror = () => {
        clearTimeout(timer);
        script.remove();
        reject(new Error("Не удалось загрузить MAX SDK"));
      };
      document.body.appendChild(script);
    });
    // Ошибка сбрасывает кэш, чтобы повторная попытка могла загрузить SDK заново.
    webAppScriptPromise.catch(() => {
      webAppScriptPromise = null;
    });
  }
  return webAppScriptPromise;
}

export function RoleSelect({ onChoose }: { onChoose: (role: AppRole, user: UserProfile) => void }) {
  const router = useRouter();
  const { user } = useSession();
  const [loading, setLoading] = useState<AppRole | null>(null);
  const [nameHint, setNameHint] = useState("");
  const [error, setError] = useState<string | null>(null);

  const ensureWebApp = async (): Promise<MaxWebApp | undefined> => {
    let webApp = getWebApp();
    if (webApp || typeof window === "undefined") return webApp;

    await loadWebAppScript();
    webApp = getWebApp();
    const unsafeUser = webApp?.initDataUnsafe?.user;
    if (unsafeUser?.first_name) setNameHint(String(unsafeUser.first_name));
    return webApp;
  };

  const handleSelect = async (role: AppRole) => {
    if (loading !== null) return;
    setError(null);
    setLoading(role);
    try {
      // Уже вошедший пользователь меняет роль сразу, без выхода и повторного входа.
      if (user) {
        const { user: updated } = await api.auth.switchRole(role);
        enableMaxAutoLogin();
        onChoose(role, updated);
        return;
      }

      let initData = readMaxInitData();
      if (!initData) {
        try {
          await ensureWebApp();
          initData = readMaxInitData();
        } catch {
          initData = null;
        }
      }

      // Вне MAX роль можно выбрать после входа по телефону — откроем форму нужной роли.
      if (!initData) {
        router.replace(role === "driver" ? "/login?role=driver" : "/login");
        return;
      }

      const res = await fetch("/api/auth/max", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // На сервер уходит только подписанная строка; initDataUnsafe используется для подсказки.
        body: JSON.stringify({ initData, role }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: UserProfile;
        token?: string;
        error?: { message?: string };
      };
      if (!res.ok || !data.user) {
        throw new Error(data.error?.message || "Ошибка входа");
      }
      // Сессия должна работать и без cookie (прокси превью их удаляет).
      if (typeof data.token === "string") setSessionToken(data.token);
      enableMaxAutoLogin();
      onChoose(role, data.user);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Не удалось выбрать роль. Попробуйте ещё раз.",
      );
    } finally {
      setLoading(null);
    }
  };

  return (
    <main className="relative flex min-h-dvh w-full flex-col overflow-hidden bg-[#F2F3F5] text-ink">
      <TuberBackdrop />

      {/* Машина в фирменных цветах на фоне */}
      <div className="pointer-events-none absolute -bottom-14 left-1/2 z-0 h-56 w-[360px] max-w-[110%] -translate-x-1/2 opacity-90">
        <TaxiArt view="top" className="h-full w-full" />
      </div>

      <div className="relative z-10 flex flex-1 flex-col justify-center px-6 py-12">
        <div className="flex flex-col items-center">
          <BrandMark className="h-20 w-20 drop-shadow-[0_8px_18px_rgba(20,21,23,0.12)]" />
          <span className="mt-2 text-[42px] font-black leading-none tracking-tight">рядом</span>
        </div>

        <GlassCard className="mt-10 p-6">
          <span className="inline-flex h-1.5 w-10 rounded-full bg-[#FFDB4D]" aria-hidden="true" />
          <div className="mt-4 text-center" aria-label="Выбор роли">
            <h1 className="text-[28px] font-bold leading-tight">Кто вы?</h1>
            <p className="mt-2 text-sm leading-snug text-muted">
              {nameHint
                ? `${nameHint}, выберите роль — в следующий раз приложение откроется сразу.`
                : "Выберите роль — в следующий раз приложение откроется сразу."}
            </p>
          </div>

          {error ? (
            <div className="mt-4">
              <ErrorBanner message={error} />
            </div>
          ) : null}

          <div className="mt-6 flex flex-col gap-3" aria-busy={loading !== null}>
            {OPTIONS.map((option) => (
              <button
                key={option.role}
                id={`role-${option.role}`}
                type="button"
                onClick={() => void handleSelect(option.role)}
                disabled={loading !== null}
                className="group flex min-h-24 items-center gap-4 rounded-[22px] border border-black/[0.06] bg-[#F2F3F5] p-4 text-left transition hover:border-[#F2C200]/60 active:scale-[0.99] disabled:opacity-50"
              >
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#FFDB4D] text-3xl" aria-hidden="true">
                  <Icon name={option.icon} className="h-7 w-7" strokeWidth={1.6} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-bold text-ink">{option.title}</span>
                  <span className="block text-sm leading-snug text-muted">{option.text}</span>
                </span>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFDB4D] text-lg font-bold text-[#21201F]" aria-hidden="true">
                  <Icon name="chevron-right" className="h-5 w-5" strokeWidth={2.2} />
                </span>
              </button>
            ))}
          </div>

          <p className="mt-5 text-center text-xs text-muted">
            Роль можно сменить на экране входа или в настройках.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-t border-black/[0.06] pt-4 text-sm">
            <Link href="/login" className="font-bold text-[#21201F] underline underline-offset-4">
              Вход по паролю
            </Link>
            <span className="text-[#C7C7CC]" aria-hidden="true">·</span>
            <Link href="/login?role=driver" className="font-bold text-[#21201F] underline underline-offset-4">
              Водителю
            </Link>
          </div>
        </GlassCard>
      </div>
    </main>
  );
}