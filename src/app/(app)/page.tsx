import { redirect } from "next/navigation";
import { can } from "@/lib/roles";
import { requireUser } from "@/lib/session";

// Главная: сотрудники попадают в «Обзор», клиенты — в личный кабинет.
export default async function HomePage() {
  const user = await requireUser();
  redirect(can(user.role, "dashboard.view") ? "/dashboard" : "/profile");
}
