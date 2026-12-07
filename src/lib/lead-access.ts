import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { can } from "@/lib/roles";

// Кто какие заявки видит (урок 7): эксперт — все, куратор — только назначенные ему.
export function leadScope(user: { id: string; role: string }): Prisma.LeadWhereInput {
  return can(user.role, "leads.view_all") ? {} : { assigneeId: user.id };
}
