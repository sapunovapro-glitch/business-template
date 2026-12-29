"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, BookOpenCheck, Building2, Inbox, CalendarCheck, CalendarClock, CalendarPlus, CreditCard, FileText, GraduationCap, Library, Mail, MessagesSquare, LifeBuoy, Sunrise, Telescope, ShoppingBag, History, LayoutDashboard, Rocket, UserRound, Users } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { UserMenu } from "@/components/user-menu";
import type { NavItem } from "@/lib/navigation";

const ICONS: Record<NavItem["icon"], React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  users: Users,
  courses: BookOpen,
  students: GraduationCap,
  payments: CreditCard,
  purchases: ShoppingBag,
  booking: CalendarPlus,
  bookings: CalendarCheck,
  schedule: CalendarClock,
  learn: BookOpenCheck,
  leads: Inbox,
  files: FileText,
  audit: History,
  launch: Rocket,
  mailings: Mail,
  knowledge: Library,
  chats: MessagesSquare,
  questions: LifeBuoy,
  reports: Sunrise,
  competitors: Telescope,
  profile: UserRound,
};

type Props = {
  appName: string;
  items: NavItem[];
  user: { name: string; email: string; image: string | null; roleLabel: string };
};

export function AppSidebar({ appName, items, user }: Props) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  // На телефоне закрываем меню после перехода в раздел
  const closeMobile = () => setOpenMobile(false);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/" onClick={closeMobile} />}>
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <Building2 className="size-4" />
              </div>
              <span className="truncate font-semibold">{appName}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => {
                const Icon = ICONS[item.icon];
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton isActive={active} tooltip={item.title} render={<Link href={item.href} onClick={closeMobile} />}>
                      <Icon />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <UserMenu user={user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
