import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Быстрая предварительная проверка: если cookie входа нет — сразу на страницу входа.
// Это НЕ защита данных. Настоящая проверка — в src/lib/session.ts на каждой странице и в каждом действии.

// /request — публичная форма «Оставить заявку» (урок 7), /catalog — каталог курсов (урок 9),
// /privacy и /offer — политика и оферта (урок 10)
// /unsubscribe — отписка от рассылки по ссылке из письма (модуль автоматизации, урок 2)
const PUBLIC_PATHS = ["/login", "/register", "/request", "/catalog", "/privacy", "/offer", "/unsubscribe"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const hasSession = Boolean(getSessionCookie(request));

  if (!hasSession && !isPublic) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Не трогаем API, служебные файлы Next.js и статику
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp)$).*)"],
};
