import { LoginFlow } from "@/features/authentication/LoginFlow";

/**
 * /login — вход по телефону и паролю. По умолчанию открывается роль пассажира,
 * с ?role=driver — вход и регистрация водителя. После успешного входа LoginFlow
 * клиентским переходом открывает раздел выбранной роли.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { role } = await searchParams;
  const value = Array.isArray(role) ? role[0] : role;
  return <LoginFlow role={value === "driver" ? "driver" : "passenger"} />;
}
