import Link from "next/link";
import type { ReactNode } from "react";

type ArrowLinkProps = {
  href: string;
  children: ReactNode;
  className?: string;
  variant?: "primary" | "dark" | "inverse" | "inverse-blue";
};

const variantStyles: Record<string, string> = {
  primary: "bg-[var(--landing-accent)] text-white hover:bg-[#2845dd]",
  dark: "bg-[var(--landing-text)] text-[var(--landing-bg)] hover:bg-[#222]",
  inverse: "bg-[var(--landing-bg)] text-[var(--landing-text)] hover:bg-white",
  "inverse-blue":
    "bg-white text-[var(--landing-accent)] hover:bg-white/90",
};

/**
 * Animated CTA link with a right-arrow that shifts on hover.
 * Pure CSS hover animation — no JavaScript needed.
 */
export function ArrowLink({
  href,
  children,
  className = "",
  variant = "primary",
}: ArrowLinkProps) {
  return (
    <Link
      href={href}
      className={`group inline-flex items-center gap-3 px-8 py-4 text-sm font-semibold tracking-[0.08em] uppercase transition-all duration-300 ${variantStyles[variant]} ${className}`}
    >
      {children}
      <span
        aria-hidden="true"
        className="inline-block transition-transform duration-300 group-hover:translate-x-1.5"
      >
        →
      </span>
    </Link>
  );
}
