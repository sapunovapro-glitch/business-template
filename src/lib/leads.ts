// Учёт заявок (урок 7): статусы, источники, телефоны и разбор CSV из Excel.
// Только вычисления, без базы — их легко проверить тестами.

export const LEAD_STATUSES = ["new", "consultation", "awaiting_payment", "paid", "rejected"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

// Свои статусы под бизнес меняются здесь
export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: "Новая",
  consultation: "Консультация",
  awaiting_payment: "Ждёт оплаты",
  paid: "Оплачено",
  rejected: "Отказ",
};

export const LEAD_SOURCES = ["site", "telegram", "webinar", "call", "other"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  site: "Сайт",
  telegram: "Telegram",
  webinar: "Вебинар",
  call: "Звонок",
  other: "Другое",
};

export function leadStatusLabel(status: string): string {
  return LEAD_STATUS_LABELS[status as LeadStatus] ?? status;
}

export function leadSourceLabel(source: string): string {
  return LEAD_SOURCE_LABELS[source as LeadSource] ?? source;
}

/** Телефон → только цифры, российский номер к виду 7XXXXXXXXXX. Неверный → null */
export function normalizePhone(value: string): string | null {
  let digits = value.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("8")) digits = `7${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("9")) digits = `7${digits}`;
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

/** 79001234567 → +7 900 123-45-67 */
export function formatPhone(digits: string): string {
  const m = /^7(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(digits);
  return m ? `+7 ${m[1]} ${m[2]}-${m[3]}-${m[4]}` : `+${digits}`;
}

// ─── CSV ────────────────────────────────────────────────────────────────

/** Разбор CSV: разделитель «;» (так сохраняет русский Excel) или «,», кавычки, переносы строк в ячейках. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Безопасная ячейка CSV: кавычки и защита от формул в Excel (=, +, -, @ в начале). */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export type ImportedLead = {
  name: string;
  phone: string;
  email: string;
  source: LeadSource;
  status: LeadStatus;
  comment: string;
};

const HEADERS: Record<keyof ImportedLead, string[]> = {
  name: ["имя", "фио", "клиент", "name"],
  phone: ["телефон", "тел", "phone", "номер"],
  email: ["почта", "email", "e-mail", "эл. почта"],
  source: ["источник", "откуда", "source"],
  status: ["статус", "этап", "status"],
  comment: ["комментарий", "примечание", "comment"],
};

function findKey<T extends string>(labels: Record<T, string>, value: string, fallback: T): T {
  const v = value.trim().toLowerCase();
  const match = (Object.entries(labels) as [T, string][]).find(([key, label]) => key === v || label.toLowerCase() === v);
  return match ? match[0] : fallback;
}

/**
 * Строки таблицы → заявки. Первая строка — заголовки (Имя, Телефон, Почта, Источник, Статус, Комментарий).
 * Строки без имени или с неверным телефоном попадают в ошибки с номером строки.
 */
export function rowsToLeads(rows: string[][]): { leads: ImportedLead[]; errors: string[] } {
  if (rows.length === 0) return { leads: [], errors: ["Файл пустой"] };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = Object.fromEntries(
    (Object.keys(HEADERS) as (keyof ImportedLead)[]).map((key) => [key, header.findIndex((h) => HEADERS[key].includes(h))]),
  ) as Record<keyof ImportedLead, number>;
  if (col.name < 0 || col.phone < 0) {
    return { leads: [], errors: ["В первой строке нужны столбцы «Имя» и «Телефон»"] };
  }

  const leads: ImportedLead[] = [];
  const errors: string[] = [];
  rows.slice(1).forEach((row, i) => {
    const line = i + 2;
    const get = (key: keyof ImportedLead) => (col[key] >= 0 ? (row[col[key]] ?? "").trim() : "");
    const name = get("name").slice(0, 100);
    const phone = normalizePhone(get("phone"));
    if (!name) return errors.push(`Строка ${line}: нет имени`);
    if (!phone) return errors.push(`Строка ${line}: неверный телефон`);
    leads.push({
      name,
      phone,
      email: get("email").slice(0, 200),
      source: findKey(LEAD_SOURCE_LABELS, get("source"), "other"),
      status: findKey(LEAD_STATUS_LABELS, get("status"), "new"),
      comment: get("comment").slice(0, 1000),
    });
  });
  return { leads, errors };
}
