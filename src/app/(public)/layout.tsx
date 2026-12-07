import { Building2 } from "lucide-react";
import { APP_NAME } from "@/lib/config";

// Публичные страницы — доступны без входа (форма заявки, позже каталог).
export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-svh flex-col items-center gap-6 bg-muted/40 p-6">
      <div className="flex items-center gap-2 text-lg font-semibold">
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Building2 className="size-4" />
        </div>
        {APP_NAME}
      </div>
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
