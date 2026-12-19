"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/shared/api";
import { useRequireAuth, useSession } from "@/shared/session";
import { clearStoredRole } from "@/shared/role";
import { NAVIGATOR_TEXT, type UserProfile } from "@/shared/types";
import { formatPhone } from "@/core/phone";
import { Button, BottomNav, ErrorBanner } from "@/core/widgets/ui";
import { SplashScreen } from "@/core/widgets/SplashScreen";
import { BrandMark } from "@/core/widgets/BrandMark";
import { GlassCard, TuberBackdrop, TuberHeader } from "@/core/widgets/TuberUI";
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

type RowProps = {
  icon: "edit" | "phone" | "shield" | "swap" | "logout";
  label: string;
  value?: string | null;
  note?: string | null;
  trailing?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
};

function Row({ icon, label, value, note, trailing, onClick, disabled }: RowProps) {
  const content = (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F2F3F5] text-lg" aria-hidden="true">
        <Icon name={icon} className="h-6 w-6" strokeWidth={1.8} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">{label}</span>
        {value ? <span className="block truncate text-xs text-muted">{value}</span> : null}
        {note ? <span className="mt-0.5 block text-[11px] leading-tight text-muted">{note}</span> : null}
      </span>
      {trailing ? <span className="shrink-0">{trailing}</span> : null}
    </>
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} disabled={disabled} className="flex w-full items-center gap-3 py-3 text-left transition-opacity disabled:opacity-50">
        {content}
      </button>
    );
  }
  return <div className="flex items-center gap-3 py-3">{content}</div>;
}

export default function SettingsPage() {
  const router = useRouter();
  const { user, loading } = useRequireAuth();
  const { setUser, signOut } = useSession();
  const [name, setName] = useState("");
  const [nameOpen, setNameOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!user) return;
    void Promise.resolve().then(() => setName(user.name));
  }, [user]);

  if (loading || !user) {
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
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось сохранить");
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

  return (
    <main className="relative flex min-h-dvh w-full flex-col bg-[#F2F3F5] text-ink">
      <TuberBackdrop />

      <TuberHeader onBack={() => router.push("/home")} onProfile={() => router.push("/settings")} />

      <h1 className="relative z-10 mt-8 px-6 text-[34px] font-bold leading-tight tracking-tight">Профиль</h1>

      <div className="relative z-10 flex flex-1 flex-col gap-4 px-4 pb-4 pt-6">
        {/* Шапка профиля: знак «Р», имя и телефон */}
        <GlassCard className="flex items-center gap-4 p-5">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#FFDB4D] ring-2 ring-black/10">
            <BrandMark className="h-10 w-10" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xl font-bold text-ink">{user.name}</span>
            <span className="mt-0.5 block text-sm text-muted">{formatPhone(user.phone)}</span>
          </span>
          <span className="shrink-0 rounded-full border border-[#F2C200]/60 bg-[#FFF7D6] px-3 py-1 text-xs font-semibold text-[#21201F]">
            Пассажир
          </span>
        </GlassCard>

        <Group title="Личные данные">
          <Row icon="edit" label="Имя" value={user.name} trailing={<Icon name="chevron-right" className="h-5 w-5 text-muted" strokeWidth={2} />} onClick={() => setNameOpen((open) => !open)} />
          {nameOpen ? (
            <div className="flex flex-col gap-2 py-3">
              <input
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
                onClick={() => save({ name })}
                className="!rounded-2xl"
              >
                Сохранить имя
              </Button>
              {saved ? <div className="text-center text-sm font-semibold text-[#21201F]">Сохранено</div> : null}
            </div>
          ) : null}
          <Row icon="phone" label="Телефон" value={formatPhone(user.phone)} />
          <Row icon="shield" label="Роль" value="Пассажир" note="Меняется при входе в другой роли или через «Сменить роль»" />
        </Group>

        <Group title="Карта и навигатор">
          <div className="py-3 text-xs leading-snug text-muted">
            Переключает подложку карты на главном экране и в заказе (Яндекс Карты, 2ГИС или Google Карты) и сохраняется в профиле.
          </div>
          {NAVIGATORS.map((n) => (
            <button
              key={n}
              type="button"
              disabled={saving}
              onClick={() => save({ navigator: n })}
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
          <Row icon="swap" label="Сменить роль" trailing={<Icon name="chevron-right" className="h-5 w-5 text-muted" strokeWidth={2} />} onClick={switchRole} disabled={signingOut} />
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
        <BottomNav />
      </div>
    </main>
  );
}