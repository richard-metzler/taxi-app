"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/shared/session";
import { SplashScreen } from "@/core/widgets/SplashScreen";
import type { AppRole } from "@/shared/role";

export function AuthGate({ children, role }: { children: ReactNode; role: AppRole }) {
  const { user, loading, redirectingAfterSignOut } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (loading || redirectingAfterSignOut) return;

    // 🚀 Если нет пользователя или его роль не совпадает с требуемой,
    // возвращаемся на главную (тихий вход или онбординг).
    // Переход клиентский: полная перезагрузка потеряла бы сессию из памяти,
    // когда браузер блокирует localStorage.
    if (!user || user.role !== role) {
      router.replace("/");
    }
  }, [user, loading, role, router, redirectingAfterSignOut]);

  // Пока сессия не загружена (и во время перенаправления) показываем стартовый экран.
  if (loading || redirectingAfterSignOut || !user || user.role !== role) {
    return <SplashScreen />;
  }

  return <>{children}</>;
}
