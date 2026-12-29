// Роли и права доступа.
// Это единственное место, где решается, кому что можно.
// Проверки вызываются на сервере (в страницах, server actions и API),
// а в интерфейсе — только чтобы спрятать лишние кнопки.

export const ROLES = ["admin", "manager", "client"] as const;
export type Role = (typeof ROLES)[number];

// Названия ролей для онлайн-школы (урок 3).
// Внутренние ключи (admin, manager, client) не меняем — меняются только подписи в интерфейсе,
// поэтому база и уже созданные пользователи остаются как есть.
export const ROLE_LABELS: Record<Role, string> = {
  admin: "Эксперт",
  manager: "Куратор",
  client: "Ученик",
};

// Список действий в приложении. Добавляя новый раздел,
// добавьте сюда его действия и укажите, каким ролям они разрешены.
export const PERMISSIONS = {
  "dashboard.view": ["admin", "manager"],
  "users.view": ["admin"],
  "users.manage": ["admin"],
  "files.view_all": ["admin"],
  "audit.view": ["admin"],
  "courses.view": ["admin", "manager"],
  "courses.manage": ["admin"],
  // Список учеников: эксперт и кураторы (только просмотр)
  "students.view": ["admin", "manager"],
  // Оплаты (урок 4): ученик покупает курсы, все оплаты видит и отмечает только эксперт
  "purchases.view": ["client"],
  "payments.view": ["admin"],
  "payments.manage": ["admin"],
  // Онлайн-запись (урок 5): ученик записывается, записи видят эксперт и кураторы,
  // отменяет и переносит, а также настраивает расписание — эксперт
  "booking.create": ["client"],
  "bookings.view": ["admin", "manager"],
  "bookings.manage": ["admin"],
  "schedule.manage": ["admin"],
  // Кабинет ученика и уроки (урок 6): ученик проходит оплаченные курсы, уроки создаёт эксперт
  "learn.view": ["client"],
  "lessons.manage": ["admin"],
  // Учёт заявок (урок 7): кураторы видят свои заявки, эксперт — все, назначает кураторов и загружает из Excel
  "leads.view": ["admin", "manager"],
  "leads.view_all": ["admin"],
  "leads.import": ["admin"],
  // Дашборд (урок 8): выручку и показатели всей школы видит только эксперт, куратор — свои результаты
  "revenue.view": ["admin"],
  // Запуск (урок 10): проверка готовности к работе с клиентами
  "launch.view": ["admin"],
  // Бот школы (модуль автоматизации, урок 2): Telegram подключают сотрудники, рассылки делает эксперт
  "telegram.connect": ["admin", "manager"],
  "mailings.manage": ["admin"],
  // ИИ в боте школы (модуль автоматизации, урок 3): базу знаний ведёт эксперт
  "knowledge.manage": ["admin"],
  // Бот продаж (модуль автоматизации, урок 4): переписку видят эксперт и куратор (только своих клиентов)
  "chats.view": ["admin", "manager"],
  // Бот поддержки (модуль автоматизации, урок 5): подключает ученик, на вопросы отвечают эксперт и кураторы
  "support.connect": ["client"],
  "questions.view": ["admin", "manager"],
  // Утренняя сводка (модуль автоматизации, урок 6): настраивает эксперт
  "reports.manage": ["admin"],
  // Конкуренты и аудитория (модуль автоматизации, урок 7): только эксперт
  "competitors.manage": ["admin"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function can(role: string | null | undefined, permission: Permission): boolean {
  if (!isRole(role)) return false;
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function roleLabel(role: string): string {
  return isRole(role) ? ROLE_LABELS[role] : role;
}
