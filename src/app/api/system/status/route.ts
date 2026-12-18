import { NextResponse } from "next/server";
import { db } from "@/db";
import { drivers } from "@/db/schema";
import { and, eq, count, or } from "drizzle-orm";

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [result] = await db
      .select({ value: count() })
      .from(drivers)
      .where(
        or(
          and(
            eq(drivers.isOnline, true),
            eq(drivers.isBusy, false),
            eq(drivers.isApproved, true),
          ),
          // Демо-водители доступны диспетчеру для назначения, даже когда их нет «на линии».
          and(eq(drivers.isSimulated, true), eq(drivers.isBusy, false)),
        ),
      );
      
    return NextResponse.json({ count: Number(result.value) });
  } catch (error) {
    console.error("[system/status] Ошибка:", error);
    return NextResponse.json({ count: 0 });
  }
}
