import { NextResponse } from "next/server";
import { Errors, handleApiError } from "@/core/errors";
import { isValidLatLng } from "@/core/geo";
import { requirePassenger } from "@/server/auth";
import { buildRoute } from "@/server/routing";

export const dynamic = "force-dynamic";

/** GET /api/route?fromLat=..&fromLng=..&toLat=..&toLng=.. — автомобильный маршрут по дорогам. */
export async function GET(req: Request) {
  try {
    await requirePassenger();
    const url = new URL(req.url);
    const from = {
      latitude: Number(url.searchParams.get("fromLat")),
      longitude: Number(url.searchParams.get("fromLng")),
    };
    const to = {
      latitude: Number(url.searchParams.get("toLat")),
      longitude: Number(url.searchParams.get("toLng")),
    };
    if (!isValidLatLng(from) || !isValidLatLng(to)) {
      throw Errors.validation("Некорректные координаты маршрута");
    }
    const route = await buildRoute(from, to);
    return NextResponse.json(route, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return handleApiError(e);
  }
}
