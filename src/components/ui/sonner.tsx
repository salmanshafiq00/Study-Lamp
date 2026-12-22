"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2 } from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/** Study Lamp themed Sonner toaster synced with next-themes. */
export function Toaster(props: ToasterProps) {
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";

  return (
    <Sonner
      theme={theme}
      richColors
      closeButton
      position="top-right"
      duration={3800}
      className="sl-toaster"
      icons={{
        success: <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />,
        info: <Info className="h-4 w-4 shrink-0" aria-hidden />,
        warning: <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />,
        error: <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />,
        loading: <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "sl-toast group font-sans shadow-lg backdrop-blur-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          title: "text-sm font-medium leading-snug",
          description: "text-xs leading-relaxed opacity-85",
          actionButton:
            "!bg-primary !text-primary-foreground hover:!bg-primary/90 !rounded-md !px-2.5 !py-1 !text-xs !font-medium transition-colors",
          cancelButton:
            "!bg-secondary !text-secondary-foreground hover:!bg-secondary/80 !rounded-md !px-2.5 !py-1 !text-xs !font-medium transition-colors",
          closeButton: "sl-toast-close",
        },
      }}
      {...props}
    />
  );
}
