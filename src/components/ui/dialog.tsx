"use client";
import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useBottomSheetDrag } from "@/hooks/useBottomSheetDrag";
import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn("sl-overlay fixed inset-0 z-50 bg-black/50 backdrop-blur-sm", className)}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

function DialogFocusCapture({ openerRef }: { openerRef: React.MutableRefObject<HTMLElement | null> }) {
  const [opener] = React.useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  );
  React.useEffect(() => {
    openerRef.current = opener;
  }, [opener, openerRef]);
  return null;
}

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { hideClose?: boolean; sheet?: boolean }
>(({ className, children, hideClose = false, sheet = false, onCloseAutoFocus, onInteractOutside, onTouchStart, onTouchMove, onTouchEnd, onTouchCancel, ...props }, ref) => {
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const openerRef = React.useRef<HTMLElement | null>(null);
  const { sheetRef, dragHandlers } = useBottomSheetDrag(sheet, () => {
    closeRef.current?.click();
  });

  const mergedRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      sheetRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref, sheetRef],
  );

  React.useEffect(() => {
    return () => {
      // Defensive cleanup: Radix DismissableLayer can leave pointer-events: none on
      // <body> when a Dialog opens on the same tick a DropdownMenu is closing.
      window.setTimeout(() => {
        if (
          document.body.style.pointerEvents === "none" &&
          !document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"][data-state="open"]')
        ) {
          document.body.style.pointerEvents = "";
        }
      }, 0);
    };
  }, []);

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={mergedRef}
        onTouchStart={(event) => {
          dragHandlers.onTouchStart?.(event);
          onTouchStart?.(event);
        }}
        onTouchMove={(event) => {
          dragHandlers.onTouchMove?.(event);
          onTouchMove?.(event);
        }}
        onTouchEnd={(event) => {
          dragHandlers.onTouchEnd?.();
          onTouchEnd?.(event);
        }}
        onTouchCancel={(event) => {
          dragHandlers.onTouchCancel?.();
          onTouchCancel?.(event);
        }}
        className={cn(
          sheet
            ? "sl-sheet fixed inset-x-0 bottom-0 left-0 top-auto z-50 grid w-full max-w-none translate-x-0 translate-y-0 gap-3 rounded-b-none rounded-t-2xl border-x-0 border-b-0 border-t border-border bg-card p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl max-h-[85dvh] overflow-y-auto overscroll-contain"
            : "sl-dialog fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-1rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-3 rounded-lg border border-border bg-card p-4 sm:p-5 shadow-lg max-h-[90dvh] overflow-y-auto",
          className
        )}
        {...props}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event);
          if (event.defaultPrevented) return;
          const opener = openerRef.current;
          if (!opener) return;
          window.requestAnimationFrame(() => {
            const active = document.activeElement;
            if ((!active || active === document.body) && opener.isConnected && opener !== document.body) {
              opener.focus({ preventScroll: true });
            }
          });
        }}
        onInteractOutside={(event) => {
          // The Google Picker is appended to <body>; using it must not close the dialog underneath.
          if ((event.target as Element | null)?.closest?.(".picker-dialog, .picker-dialog-bg")) event.preventDefault();
          onInteractOutside?.(event);
        }}
      >
        <DialogFocusCapture openerRef={openerRef} />
        {sheet && (
          <div data-sheet-handle className="mx-auto -mt-1 mb-0.5 flex w-14 shrink-0 cursor-grab justify-center py-1" aria-hidden="true">
            <span className="h-1 w-10 rounded-full bg-muted-foreground/30" />
          </div>
        )}
        {children}
        {hideClose ? (
          sheet ? <DialogPrimitive.Close ref={closeRef} className="sr-only" aria-hidden tabIndex={-1} /> : null
        ) : (
          <DialogPrimitive.Close ref={closeRef} className="absolute right-3 top-3 rounded-sm opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col gap-1.5 text-left", className)} {...props} />
);
const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />
);

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn("font-display text-base font-semibold", className)} {...props} />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog, DialogPortal, DialogOverlay, DialogTrigger, DialogClose,
  DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription,
};
