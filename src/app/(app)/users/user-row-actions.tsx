"use client";
import { useTransition } from "react";
import { Ban, MoreHorizontal, ShieldCheck, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROLES, ROLE_LABELS } from "@/lib/roles";
import type { ActionResult } from "@/lib/action-result";
import { changeRole, setBanned } from "./actions";

export function UserRowActions({ userId, role, banned }: { userId: string; role: string; banned: boolean }) {
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult>) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        if (result.message) toast.success(result.message);
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" disabled={pending} aria-label="Действия" />}
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Сменить роль</DropdownMenuLabel>
          {ROLES.filter((r) => r !== role).map((r) => (
            <DropdownMenuItem key={r} onClick={() => run(() => changeRole({ userId, role: r }))}>
              <ShieldCheck />
              {ROLE_LABELS[r]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {banned ? (
          <DropdownMenuItem onClick={() => run(() => setBanned({ userId, banned: false }))}>
            <Undo2 />
            Разблокировать
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem variant="destructive" onClick={() => run(() => setBanned({ userId, banned: true }))}>
            <Ban />
            Заблокировать
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
