import { getProviderByName, processNotification } from "@/lib/payments";

// Сюда банк присылает уведомления об оплате: /api/payments/notify/tbank
// Вход здесь не нужен — банк не пользователь. Защита — проверка подписи в переходнике банка.

export async function POST(request: Request, ctx: RouteContext<"/api/payments/notify/[provider]">) {
  const { provider: name } = await ctx.params;
  const provider = getProviderByName(name);
  if (!provider || !provider.automatic || name === "demo") {
    // Учебная касса присылает уведомления изнутри сервиса, а не по этому адресу
    return new Response("Not found", { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  let notification;
  try {
    notification = provider.parseNotification(body);
  } catch (error) {
    console.error("[payments] не удалось проверить уведомление", error);
    return new Response("Server error", { status: 500 });
  }
  if (!notification) {
    console.error(`[payments] отклонено уведомление ${name}: неверная подпись`);
    return new Response("Invalid signature", { status: 400 });
  }

  const result = await processNotification(provider, notification);
  if (result === "amount_mismatch") return new Response("Amount mismatch", { status: 400 });
  // В остальных случаях отвечаем банку «принято», чтобы он не повторял уведомление
  return provider.notificationResponse();
}
