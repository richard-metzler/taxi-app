"use client";

import { useState } from "react";
import Link from "next/link";
import { BrandMark } from "@/core/widgets/BrandMark";
import { GlassCard, TaxiArt, TuberBackdrop } from "@/core/widgets/TuberUI";
import type { AppRole } from "@/shared/role";
import type { UserProfile } from "@/shared/types";
import { setSessionToken } from "@/shared/api";
import { enableMaxAutoLogin } from "@/shared/max-login";

/** Минимальный интерфейс MAX Bridge: unsafe-данные — только для подсказок в интерфейсе. */
type MaxWebApp = {
  initData?: string;
  initDataUnsafe?: { user?: { id?: number | string; first_name?: string; last_name?: string } };
};
function getWebApp(): MaxWebApp | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { WebApp?: MaxWebApp }).WebApp;
}

const OPTIONS: { role: AppRole; icon: string; title: string; text: string }[] = [
  { role: "passenger", icon: "🧍", title: "Я пассажир", text: "Заказать поездку по городу" },
  { role: "driver", icon: "🚖", title: "Я водитель", text: "Принимать заказы и возить пассажиров" },
];

export function RoleSelect({ onChoose }: { onChoose: (role: AppRole, user: UserProfile) => void }) {
  const [loading, setLoading] = useState<AppRole | null>(null);
  const [nameHint, setNameHint] = useState("");

  const ensureWebApp = async (): Promise<MaxWebApp | undefined> => {
    let webApp = getWebApp();
    if (webApp || typeof window === "undefined") return webApp;

    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://st.max.ru/js/max-web-app.js";
      script.integrity = "sha384-DBHJBcpeTCUuptwLqB8FuQxMBBXDafKtyM/kOg+3PkHhCDtMaCcbpNliwOqgCjoA";
      script.crossOrigin = "anonymous";
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Не удалось загрузить MAX SDK"));
      document.body.appendChild(script);
    });
    webApp = getWebApp();
    const unsafeUser = webApp?.initDataUnsafe?.user;
    if (unsafeUser?.first_name) setNameHint(String(unsafeUser.first_name));
    return webApp;
  };

  const handleSelect = async (role: AppRole) => {
    enableMaxAutoLogin();
    setLoading(role);
    try {
      const webApp = await ensureWebApp();
      const initData = webApp?.initData;
      if (!initData) {
        alert("Не удалось получить данные MAX. Откройте приложение через MAX.");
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
      onChoose(role, data.user);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Ошибка");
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

          <div className="mt-6 flex flex-col gap-3">
            {OPTIONS.map((option) => (
              <button
                key={option.role}
                id={`role-${option.role}`}
                type="button"
                onClick={() => handleSelect(option.role)}
                disabled={loading !== null}
                className="group flex min-h-24 items-center gap-4 rounded-[22px] border border-black/[0.06] bg-[#F2F3F5] p-4 text-left transition hover:border-[#F2C200]/60 active:scale-[0.99] disabled:opacity-50"
              >
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#FFDB4D] text-3xl" aria-hidden="true">
                  {option.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-bold text-ink">{option.title}</span>
                  <span className="block text-sm leading-snug text-muted">{option.text}</span>
                </span>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFDB4D] text-lg font-bold text-[#21201F]" aria-hidden="true">
                  →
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
