import * as React from "react";
import type { LucideProps } from "lucide-react";

/** Lucide-compatible monochrome Google "G" mark for navigation items. */
export const GoogleIcon = React.forwardRef<SVGSVGElement, LucideProps>(
  ({ className, strokeWidth = 2, ...props }, ref) => (
    <svg
      ref={ref}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M18.01 5.99A8.5 8.5 0 1 0 20.5 12H13" />
    </svg>
  ),
);
GoogleIcon.displayName = "GoogleIcon";
