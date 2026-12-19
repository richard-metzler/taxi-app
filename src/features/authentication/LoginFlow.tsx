"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/shared/api";
import { useSession } from "@/shared/session";
import { clearStoredRole, homePathForRole, isAppRole, type AppRole } from "@/shared/role";
import { normalizePhone } from "@/core/phone";
import { PASSWORD_MAX_LENGTH } from "@/core/password-policy";
import { BrandMark } from "@/core/widgets/BrandMark";
import { Button, ErrorBanner } from "@/core/widgets/ui";
import { GlassCard, TaxiArt, TuberBackdrop } from "@/core/widgets/TuberUI";
import { Icon } from "@/core/widgets/icons";

type Props = { role: AppRole; notice?: string | null };

/** Поле ввода: светло-серая ячейка с жёлтой рамкой фокуса. */
const inputClass =
  "w-full rounded-2xl border border-black/[0.08] bg-[#F7F7F8] px-4 py-4 text-base text-ink outline-none transition placeholder:text-[#9B9B9B] focus:border-[#F2C200] focus:bg-white focus:ring-2 focus:ring-[#FFDB4D]/30 disabled:opacity-60";

function PasswordField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm font-semibold text-muted" htmlFor={id}>{label}</label>
      <div className="flex items-center gap-2 rounded-2xl border border-black/[0.08] bg-[#F7F7F8] pl-4 focus-within:border-[#F2C200] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#FFDB4D]/30">
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          autoComplete="current-password"
          className="min-w-0 flex-1 bg-transparent py-4 text-base text-ink outline-none placeholder:text-[#9B9B9B]"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Введите пароль"
          maxLength={PASSWORD_MAX_LENGTH}
          disabled={disabled}
          required
        />
        <button
          type="button"
          className="shrink-0 rounded-xl px-3 py-3 text-xs font-bold text-[#21201F]"
          aria-label={visible ? `Скрыть пароль: ${label}` : `Показать пароль: ${label}`}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
          disabled={disabled}
        >
          {visible ? "Скрыть" : "Показать"}
        </button>
      </div>
    </div>
  );
}

/**
 * Вход по телефону и паролю в выбранной роли.
 * Без SMS и переходов между страницами.
 */
export function LoginFlow({ role, notice }: Props) {
  const router = useRouter();
  const { completeSignIn } = useSession();
  const [phone, setPhone] = useState("+7 ");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDriver = role === "driver";

  useEffect(() => {
    if (!isDriver) void import("@/features/map/RideMap").catch(() => undefined);
  }, [isDriver]);

  const changeRole = () => {
    clearStoredRole();
    router.replace("/?switch=true");
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    const normalized = normalizePhone(phone);
    if (!normalized) {
      setError("Введите корректный номер телефона в формате +7 XXX XXX-XX-XX");
      return;
    }
    if (!password) {
      setError("Введите пароль");
      return;
    }

    setBusy(true);
    try {
      await api.auth.login({ phone: normalized, password, role });
      setPassword("");
      // Контрольная проверка сессии через тот же транспорт, которым пользуется приложение.
      const { user } = await api.auth.me();
      if (!user) {
        setError("Не удалось открыть сессию. Попробуйте войти ещё раз.");
        return;
      }
      completeSignIn(user);
      // После входа сразу открываем раздел роли. Водитель без автомобиля попадёт
      // в анкету DriverSetup, где укажет автомобиль и приложит документы.
      router.replace(homePathForRole(isAppRole(user.role) ? user.role : role));
    } catch (cause) {
      setPassword("");
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Не удалось войти. Попробуйте ещё раз.",
      );
    } finally {
      setBusy(false);
    }
  };

  const heading = isDriver ? "Вход для водителей" : "С возвращением!";
  const hint = "Войдите по номеру телефона и паролю.";

  return (
    <main className="relative flex min-h-dvh w-full flex-col overflow-hidden bg-[#F2F3F5] text-ink">
      <TuberBackdrop />

      {/* Декоративная машина внизу экрана */}
      <div className="pointer-events-none absolute -bottom-16 left-1/2 z-0 h-56 w-[360px] max-w-[110%] -translate-x-1/2 opacity-70">
        <TaxiArt view="front" className="h-full w-full" />
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-10">
        <div className="mb-6 flex flex-col items-center justify-center gap-3">
          <BrandMark className="h-16 w-16 drop-shadow-[0_8px_18px_rgba(20,21,23,0.12)]" />
          <span className="text-[36px] font-black leading-none tracking-tight">рядом</span>
          <div className="flex items-center gap-3 text-sm">
            <span id="auth-role-badge" className="rounded-full border border-[#F2C200]/60 bg-[#FFF7D6] px-3 py-1 text-xs font-bold text-[#21201F] flex items-center gap-1.5">
              <Icon name={isDriver ? "taxi" : "user"} className="h-4 w-4" strokeWidth={2} />
              {isDriver ? "Водитель" : "Пассажир"}
            </span>
            <button
              type="button"
              id="auth-change-role"
              onClick={changeRole}
              disabled={busy}
              className="text-xs font-bold text-[#21201F] underline underline-offset-4 disabled:opacity-50"
            >
              Сменить роль
            </button>
          </div>
        </div>

        {notice ? (
          <div className="mb-5 rounded-2xl border border-[#F2C200]/60 bg-[#FFF7D6] px-4 py-3 text-sm font-semibold text-[#21201F]" role="status">{notice}</div>
        ) : null}

        <GlassCard className="p-5 sm:p-6">
          <div aria-label="Вход в аккаунт">
            <div id="auth-form-panel" className="mt-0">
              <h1 className="text-2xl font-bold leading-tight">{heading}</h1>
              <p className="mt-1 text-sm text-muted">{hint}</p>

              <form onSubmit={onSubmit} className="mt-5 flex flex-col gap-4" aria-busy={busy}>
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-semibold text-muted" htmlFor="login-phone">Номер телефона</label>
                  <input
                    id="login-phone"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    className={`${inputClass} text-lg`}
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="+7 999 123-45-67"
                    disabled={busy}
                    required
                  />
                </div>

                <PasswordField
                  id="auth-password"
                  label="Пароль"
                  value={password}
                  onChange={setPassword}
                  disabled={busy}
                />

                {error ? <ErrorBanner message={error} /> : null}
                <Button type="submit" variant="primary" loading={busy} className="!rounded-2xl">
                  Войти
                </Button>
              </form>
            </div>
          </div>
        </GlassCard>
      </div>
    </main>
  );
}
