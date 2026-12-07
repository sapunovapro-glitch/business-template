import Link from "next/link";
import { Building2 } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { getOperator } from "@/lib/legal";

// Публичные страницы — доступны без входа: форма заявки (урок 7), каталог курсов (урок 9), документы (урок 10).
export default function PublicLayout({ children }: LayoutProps<"/">) {
  const op = getOperator();
  return (
    <div className="flex min-h-svh flex-col items-center gap-6 bg-muted/40 p-4 sm:p-6">
      <header className="flex w-full max-w-6xl items-center justify-between gap-4">
        <Link href="/catalog" className="flex items-center gap-2 text-lg font-semibold">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Building2 className="size-4" />
          </div>
          {APP_NAME}
        </Link>
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/catalog" className="hover:underline">
            Курсы
          </Link>
          <Link href="/login" className="hover:underline">
            Войти
          </Link>
        </nav>
      </header>
      <div className="w-full max-w-6xl flex-1">{children}</div>
      {/* Подвал с реквизитами и документами — банки проверяют это перед подключением оплаты */}
      <footer className="grid w-full max-w-6xl gap-2 border-t pt-4 text-xs text-muted-foreground sm:flex sm:justify-between">
        <div className="grid gap-0.5">
          {op.name && (
            <span>
              {op.name}
              {op.inn && `, ИНН ${op.inn}`}
              {op.ogrn && `, ОГРН ${op.ogrn}`}
            </span>
          )}
          {(op.email || op.phone) && <span>{[op.email, op.phone].filter(Boolean).join(" · ")}</span>}
        </div>
        <nav className="flex flex-wrap gap-4">
          <Link href="/offer" className="hover:underline">
            Договор-оферта
          </Link>
          <Link href="/privacy" className="hover:underline">
            Политика обработки персональных данных
          </Link>
        </nav>
      </footer>
    </div>
  );
}
