import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-5xl font-semibold">404</p>
      <div className="grid gap-1">
        <h1 className="text-lg font-medium">Страница не найдена</h1>
        <p className="text-sm text-muted-foreground">Возможно, она была удалена или у вас нет к ней доступа.</p>
      </div>
      <Link href="/" className={buttonVariants({ variant: "outline" })}>
        На главную
      </Link>
    </div>
  );
}
