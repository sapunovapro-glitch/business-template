import type { Permission } from "@/lib/roles";

// Пункты бокового меню. Новый раздел добавляйте сюда.
// permission — какое право нужно, чтобы увидеть пункт (пусто — видят все вошедшие).
// icon — ключ иконки; сами иконки подключаются в src/components/app-sidebar.tsx (https://lucide.dev/icons)

export type NavItem = {
  title: string;
  href: string;
  icon: "dashboard" | "users" | "students" | "courses" | "payments" | "purchases" | "booking" | "bookings" | "schedule" | "learn" | "leads" | "files" | "audit" | "launch" | "mailings" | "knowledge" | "chats" | "questions" | "reports" | "competitors" | "profile";
  permission?: Permission;
};

export const NAV_ITEMS: NavItem[] = [
  { title: "Обзор", href: "/dashboard", icon: "dashboard", permission: "dashboard.view" },
  { title: "Ученики", href: "/students", icon: "students", permission: "students.view" },
  { title: "Курсы", href: "/courses", icon: "courses", permission: "courses.view" },
  { title: "Заявки", href: "/leads", icon: "leads", permission: "leads.view" },
  { title: "Диалоги", href: "/chats", icon: "chats", permission: "chats.view" },
  { title: "Вопросы учеников", href: "/questions", icon: "questions", permission: "questions.view" },
  { title: "Записи", href: "/bookings", icon: "bookings", permission: "bookings.view" },
  { title: "Расписание", href: "/schedule", icon: "schedule", permission: "schedule.manage" },
  { title: "Оплаты", href: "/payments", icon: "payments", permission: "payments.view" },
  { title: "Рассылки", href: "/mailings", icon: "mailings", permission: "mailings.manage" },
  { title: "База знаний", href: "/knowledge", icon: "knowledge", permission: "knowledge.manage" },
  { title: "Сводки", href: "/reports", icon: "reports", permission: "reports.manage" },
  { title: "Конкуренты", href: "/competitors", icon: "competitors", permission: "competitors.manage" },
  { title: "Мой кабинет", href: "/learn", icon: "learn", permission: "learn.view" },
  { title: "Записаться", href: "/booking", icon: "booking", permission: "booking.create" },
  { title: "Купить курс", href: "/purchases", icon: "purchases", permission: "purchases.view" },
  { title: "Пользователи", href: "/users", icon: "users", permission: "users.view" },
  { title: "Файлы", href: "/files", icon: "files" },
  { title: "Журнал действий", href: "/audit", icon: "audit", permission: "audit.view" },
  { title: "Перед запуском", href: "/launch", icon: "launch", permission: "launch.view" },
  { title: "Профиль", href: "/profile", icon: "profile" },
];
