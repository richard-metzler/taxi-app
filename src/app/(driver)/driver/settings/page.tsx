"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "@/shared/api";
import { useRequireAuth, useSession } from "@/shared/session";
import { clearStoredRole } from "@/shared/role";
import type { DriverStateView } from "@/shared/driver-types";
import { NAVIGATOR_TEXT, type UserProfile } from "@/shared/types";
import { BrandMark } from "@/core/widgets/BrandMark";
import { formatPhone } from "@/core/phone";
import { GlassCard, TaxiArt, TuberBackdrop, TuberHeader } from "@/core/widgets/TuberUI";
import { BottomNav, Button, DRIVER_NAV, ErrorBanner } from "@/core/widgets/ui";
import { SplashScreen } from "@/core/widgets/SplashScreen";
import { Icon } from "@/core/widgets/icons";

const NAVIGATORS = Object.keys(NAVIGATOR_TEXT) as UserProfile["navigator"][];

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <GlassCard className="overflow-hidden p-5">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">{title}</h2>
      <div className="mt-2 divide-y divide-black/[0.06]">{children}</div>
    </GlassCard>
  );
}

function Row({ icon, label, value }: { icon: "edit" | "phone" | "car"; label: string; value?: string | null }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F2F3F5] text-lg" aria-hidden="true">
        <Icon name={icon} className="h-6 w-6" strokeWidth={1.8} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">{label}</span>
        {value ? <span className="block truncate text-xs text-muted">{value}</span> : null}
      </span>
    </div>
  );
}

/** Профиль водителя: имя, телефон, автомобиль, навигатор и выход. */
export default function DriverSettingsPage() {
  const router = useRouter();
  const { user } = useRequireAuth();
  const { setUser, signOut } = useSession();
  const [name, setName] = useState("");
  const [profile, setProfile] = useState<DriverStateView["driver"] | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Отдельный флаг ошибки загрузки профиля: без него блок авто навсегда показывал «Загрузка…».
  const [profileError, setProfileError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const loadProfile = useCallback(async () => {
    setProfileError(false);
    try {
      const state = await api.driver.state();
      setProfile(state.driver);
    } catch (cause) {
      setProfileError(true);
      setError(cause instanceof ApiError ? cause.message : "Не удалось загрузить профиль");
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void Promise.resolve().then(() => setName(user.name));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void Promise.resolve().then(loadProfile);
  }, [user, loadProfile]);

  if (!user) {
    return <SplashScreen />;
  }

  const save = async (patch: { name?: string; navigator?: string }) => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const { user: updated } = await api.profile.update(patch);
      setUser(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Не удалось сохранить");
    } finally {
      setSaving(false);
    }
  };

  // Обычный выход завершает сессию; смена роли оставляет вход и открывает выбор роли.
  const switchRole = () => {
    clearStoredRole();
    router.push("/?switch=true");
  };

  const leave = async () => {
    setSigningOut(true);
    setError(null);
    try {
      await signOut();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Не удалось выйти");
      setSigningOut(false);
    }
  };

  const vehicle = profile?.vehicle;

  return (
    <main className="relative flex min-h-dvh w-full flex-col bg-[#F2F3F5] text-ink">
      <TuberBackdrop />

      <TuberHeader onBack={() => router.back()} onProfile={() => router.push("/driver/settings")} />

      <h1 className="relative z-10 mt-8 px-6 text-[34px] font-bold leading-tight tracking-tight">Профиль</h1>

      <div className="relative z-10 flex flex-1 flex-col gap-4 px-4 pb-4 pt-6">
        {/* Шапка профиля: знак «Р», имя и телефон */}
        <GlassCard className="flex items-center gap-4 p-5">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#FFDB4D] ring-2 ring-black/10">
            <BrandMark className="h-10 w-10" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xl font-bold text-ink">{name || user.name}</span>
            <span className="mt-0.5 block text-sm text-muted">{formatPhone(user.phone)}</span>
          </span>
          <span className="shrink-0 rounded-full border border-[#F2C200]/60 bg-[#FFF7D6] px-3 py-1 text-xs font-semibold text-[#21201F]">
            Водитель
          </span>
        </GlassCard>

        <Group title="Личные данные">
          <Row icon="edit" label="Имя" value={name || user.name} />
          <div className="flex flex-col gap-2 py-3">
            <input
              id="driver-name"
              className="w-full rounded-2xl border border-black/[0.08] bg-[#F7F7F8] px-4 py-3 text-base text-ink outline-none transition placeholder:text-[#9B9B9B] focus:border-[#F2C200] focus:bg-white focus:ring-2 focus:ring-[#FFDB4D]/30"
              value={name}
              maxLength={60}
              aria-label="Имя"
              onChange={(e) => setName(e.target.value)}
            />
            <Button
              variant="primary"
              loading={saving}
              disabled={!name.trim() || name.trim() === user.name}
              onClick={() => void save({ name })}
              className="!rounded-2xl"
            >
              Сохранить имя
            </Button>
            {saved ? <div className="text-center text-sm font-semibold text-[#21201F]">Сохранено</div> : null}
          </div>
          <Row icon="phone" label="Телефон" value={formatPhone(user.phone)} />
        </Group>

        <Group title="Автомобиль">
          {vehicle ? (
            <div className="flex items-center gap-3 py-3">
              <span className="relative h-12 w-16 shrink-0">
                <TaxiArt view="front" className="absolute inset-0" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">
                  {vehicle.brand} {vehicle.model}
                </span>
                <span className="block truncate text-xs text-muted">
                  {vehicle.color.toLowerCase()} · {vehicle.plate} · {vehicle.tariffName}
                </span>
              </span>
            </div>
          ) : profileError ? (
            <button
              type="button"
              onClick={() => void loadProfile()}
              className="flex min-h-11 w-full items-center justify-center rounded-2xl border border-black/[0.06] bg-[#F2F3F5] px-4 py-3 text-sm font-semibold text-[#21201F] transition active:scale-[0.99]"
            >
              Не удалось загрузить автомобиль · Повторить
            </button>
          ) : (
            <div className="py-3 text-sm text-muted">Загрузка…</div>
          )}
        </Group>

        {/* Карта и навигатор */}
        <Group title="Карта и навигатор">
          <div className="py-3 text-xs leading-snug text-muted">
            Выбранный навигатор открывается кнопкой «Открыть в навигаторе» в заказе, а его карта показывается на главном экране.
          </div>
          {NAVIGATORS.map((n) => (
            <button
              key={n}
              type="button"
              disabled={saving}
              onClick={() => void save({ navigator: n })}
              className="flex w-full items-center gap-3 py-3 text-left transition-opacity disabled:opacity-50"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F2F3F5] text-lg" aria-hidden="true">
                <Icon name="compass" className="h-5 w-5" strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{NAVIGATOR_TEXT[n]}</span>
              {user.navigator === n ? (
                <span className="text-lg font-bold text-[#21201F]" aria-label="Выбрано">
                  <Icon name="check" className="h-5 w-5" strokeWidth={2.5} />
                </span>
              ) : null}
            </button>
          ))}
        </Group>

        {/* Управление аккаунтом — отдельная секция, а не часть навигатора */}
        <Group title="Аккаунт">
          <div className="flex items-center gap-3 py-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F2F3F5] text-lg" aria-hidden="true">
              <Icon name="swap" className="h-6 w-6" strokeWidth={1.8} />
            </span>
            <button
              type="button"
              onClick={switchRole}
              disabled={signingOut}
              className="flex-1 text-left text-base font-semibold text-ink transition-opacity disabled:opacity-50"
            >
              Сменить роль (выйти из аккаунта)
            </button>
          </div>
          <div className="flex items-center gap-3 py-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F2F3F5] text-lg" aria-hidden="true">
              <Icon name="logout" className="h-6 w-6" strokeWidth={1.8} />
            </span>
            <button
              type="button"
              onClick={() => void leave()}
              disabled={signingOut}
              className="flex-1 text-left text-base font-semibold text-[#21201F] transition-opacity disabled:opacity-50"
            >
              Выйти из аккаунта
            </button>
          </div>
        </Group>

        {error ? <ErrorBanner message={error} /> : null}
      </div>

      <div className="sticky bottom-0 z-40">
        <BottomNav items={DRIVER_NAV} />
      </div>
    </main>
  );
}