import { NextResponse } from "next/server";
import { handleApiError } from "@/core/errors";
import { requirePassenger } from "@/server/auth";
import { markPassengerExiting } from "@/server/orders";

/** POST /api/orders/:id/exiting — «Выхожу»: идемпотентное событие пассажира для водителя. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requirePassenger();
    const { id } = await ctx.params;
    const result = await markPassengerExiting(user, id);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return handleApiError(e);
  }
}
