"use client";

import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppChrome } from "./AppChromeContext";
import { cn } from "@/lib/utils";

/** Opens the sidebar drawer. Phones only; desktop always shows the sidebar. */
export function MobileMenuButton({ className }: { className?: string }) {
  const { openMenu, menuAttention, focusMode } = useAppChrome();
  if (focusMode) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn("relative md:hidden", className)}
      onClick={openMenu}
      aria-label={menuAttention ? "Open menu, new notifications" : "Open menu"}
      data-tour="header-menu"
    >
      <Menu />
      {menuAttention && <span aria-hidden className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent" />}
    </Button>
  );
}
