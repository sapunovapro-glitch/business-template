import "server-only";
import { db } from "@/lib/db";
import { logAction } from "@/lib/audit";
import { leadStatusLabel } from "@/lib/leads";
import { salesBotToken, telegramApi } from "@/lib/telegram";

// Оплата прошла (модуль автоматизации, урок 4).
// Заявка с той же почтой, что у ученика, сама становится «Оплачено» — эксперту не нужно менять статус руками.
// Если человек пришёл из бота продаж — бот благодарит его в Telegram.

export async function markLeadsPaid(email: string, title: string): Promise<void> {
  try {
    const normalized = email.trim().toLowerCase();
    const leads = await db.lead.findMany({
      where: {
        status: { in: ["new", "consultation", "awaiting_payment"] },
        OR: [{ email: { equals: normalized, mode: "insensitive" } }, { botContacts: { some: { email: normalized } } }],
      },
      select: { id: true, status: true },
    });
    for (const lead of leads) {
      await db.lead.update({ where: { id: lead.id }, data: { status: "paid" } });
      await logAction({ action: "lead.status_changed", entity: "lead", entityId: lead.id, details: { from: leadStatusLabel(lead.status), to: leadStatusLabel("paid"), by: "оплата на сайте" } });
    }
    const contacts = await db.botContact.findMany({
      where: {
        bot: "sales",
        blocked: false,
        OR: [{ email: normalized }, ...(leads.length ? [{ leadId: { in: leads.map((l) => l.id) } }] : [])],
      },
      select: { id: true, chatId: true },
    });
    for (const contact of contacts) {
      const text = `Оплата «${title}» прошла — спасибо! Доступ к курсу уже в личном кабинете на сайте. Вопросы по учёбе можно задавать здесь.`;
      // Больше не напоминаем об оплате
      await db.botContact.update({ where: { id: contact.id }, data: { remindedAt: new Date() } });
      if (await telegramApi("sendMessage", { chat_id: contact.chatId, text }, 10_000, salesBotToken())) {
        await db.botMessage.create({ data: { contactId: contact.id, role: "bot", text } });
      }
    }
  } catch (error) {
    console.error("[оплата] заявка не отмечена оплаченной:", error instanceof Error ? error.message : error);
  }
}
