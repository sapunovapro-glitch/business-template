import { AppSidebar } from "@/components/app-sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { APP_NAME } from "@/lib/config";
import { NAV_ITEMS } from "@/lib/navigation";
import { can, roleLabel } from "@/lib/roles";
import { requireUser } from "@/lib/session";

// Общий каркас всех внутренних страниц: боковое меню + шапка.
// Сюда попадают только вошедшие пользователи.

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const items = NAV_ITEMS.filter((item) => !item.permission || can(user.role, item.permission));

  return (
    <SidebarProvider>
      <AppSidebar
        appName={APP_NAME}
        items={items}
        user={{ name: user.name, email: user.email, image: user.image, roleLabel: roleLabel(user.role) }}
      />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>
        <main className="flex flex-1 flex-col gap-6 p-4 md:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
