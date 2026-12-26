"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageInfo } from "@/components/shared/PageInfo";
import { cn } from "@/lib/utils";
import { MobileMenuButton } from "./MobileMenuButton";

const WIDTHS = { narrow: "max-w-xl", form: "max-w-3xl", content: "max-w-6xl", full: "max-w-[87.5rem]" } as const;

/** Centered body wrapper that keeps page content aligned across routes. */
export function Page({
  width = "content", className, children, ...props
}: React.HTMLAttributes<HTMLDivElement> & { width?: keyof typeof WIDTHS }) {
  return (
    <div className={cn("page-enter mx-auto w-full min-w-0 space-y-3", WIDTHS[width], className)} {...props}>
      {children}
    </div>
  );
}

interface PageHeaderProps {
  title: string;
  /** Shown in the info popover next to the title, so it costs no vertical space. */
  info?: React.ReactNode;
  guideId?: string;
  /** Small inline extras beside the title: offline badge, tour chip, type badge. */
  badge?: React.ReactNode;
  /** Optional control placed immediately before the title (after the mobile menu button). */
  leading?: React.ReactNode;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
  className?: string;
}

/** The one title row used by every page. */
export function PageHeader({ title, info, guideId, badge, leading, back, actions, className }: PageHeaderProps) {
  return (
    <header className={cn("flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2", className)}>
      <div className="flex min-w-0 flex-1 basis-40 items-center gap-1.5">
        <MobileMenuButton className="-ml-1.5" />
        {leading}
        {back && (
          <Button asChild variant="ghost" size="icon">
            <Link href={back.href} aria-label={back.label} title={back.label}><ArrowLeft /></Link>
          </Button>
        )}
        <h1 className="min-w-0 truncate font-display text-lg font-semibold leading-8" title={title}>{title}</h1>
        {info ? <PageInfo title={title} guideId={guideId}>{info}</PageInfo> : null}
        {badge}
      </div>
      {actions ? <div className="flex max-w-full flex-wrap items-center gap-1.5">{actions}</div> : null}
    </header>
  );
}
