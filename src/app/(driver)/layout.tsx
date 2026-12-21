import type { ReactNode } from "react";
import { AuthGate } from "@/features/authentication/AuthGate";
import { DriverLiveProvider } from "@/features/driver/DriverLive";

/** Экраны водителя доступны только после входа водителя. */
export default function DriverLayout({ children }: { children: ReactNode }) {
  // Опрос и передача позиции — на всех водительских экранах, а не только на /driver.
  return (
    <AuthGate role="driver">
      <DriverLiveProvider>{children}</DriverLiveProvider>
    </AuthGate>
  );
}
