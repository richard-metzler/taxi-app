import { NextResponse } from "next/server";
import { Errors, handleApiError } from "@/core/errors";
import { readAuthBody } from "@/server/auth-response";
import { requireAccount, setUserRole } from "@/server/auth";
import { toProfile } from "@/server/profile";

/** POST /api/auth/role — смена роли текущего пользователя без выхода из аккаунта. */
export async function POST(req: Request) {
  try {
    const user = await requireAccount();
    const body = await readAuthBody(req);
    const role = body.role === "driver" || body.role === "passenger" ? body.role : null;
    if (!role) throw Errors.validation("Выберите роль: пассажир или водитель");
    if (user.role !== role) {
      await setUserRole(user.id, role);
      user.role = role;
    }
    return NextResponse.json(
      { user: toProfile(user) },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
