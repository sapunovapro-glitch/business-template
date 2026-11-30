import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// Проверка, что сервис жив и база доступна: GET /api/health
// Используется в Docker (healthcheck) и для мониторинга.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok" });
  } catch {
    return NextResponse.json({ status: "error" }, { status: 503 });
  }
}
