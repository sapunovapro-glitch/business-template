import { redirect } from "next/navigation";
import { can } from "@/lib/roles";
import { requireUser } from "@/lib/session";

// Главная: сотрудники попадают в «Обзор», ученики — в «Мой кабинет» (урок 6), остальные — в профиль.
export default async function HomePage() {
  const user = await requireUser();
  if (can(user.role, "dashboard.view")) redirect("/dashboard");
  redirect(can(user.role, "learn.view") ? "/learn" : "/profile");
}
