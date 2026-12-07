"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { SessionUser } from "@/types";
import { ROLE_DASHBOARD } from "@/lib/roles";

const navLinks = [
  { label: "Features", href: "#features" },
  { label: "Alur", href: "#roles" },
  { label: "FAQ", href: "#faq" },
  { label: "Testimonials", href: "#testimonials" },
];

export function LandingNav({ session }: { session?: SessionUser | null }) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  function handleAnchor(
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string
  ) {
    if (!href.startsWith("#")) return;
    e.preventDefault();
    setMenuOpen(false);
    const el = document.getElementById(href.slice(1));
    if (el) el.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <>
      <nav
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${
          scrolled
            ? "bg-[#F5F5F0]/95 shadow-[0_1px_0_rgba(0,0,0,0.06)] backdrop-blur-md"
            : "bg-transparent"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 md:h-20 md:px-8 lg:px-12">
          {/* Logo */}
          <Link
            href="/"
            className="font-[family-name:var(--font-landing-display)] text-lg font-bold tracking-tight text-[var(--landing-text)] md:text-xl"
          >
            Learnix
          </Link>

          {/* Desktop nav */}
          <div className="hidden items-center gap-8 md:flex">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleAnchor(e, link.href)}
                className="text-sm font-medium text-[var(--landing-muted)] transition hover:text-[var(--landing-text)]"
              >
                {link.label}
              </a>
            ))}

            {session ? (
              <Link
                href={ROLE_DASHBOARD[session.role]}
                className="rounded-full bg-[var(--landing-accent)] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#2845dd]"
              >
                Dashboard →
              </Link>
            ) : (
              <Link
                href="/login"
                className="rounded-full bg-[var(--landing-accent)] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#2845dd]"
              >
                Login →
              </Link>
            )}
          </div>

          {/* Mobile hamburger → X */}
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="relative z-50 flex size-10 items-center justify-center md:hidden"
            aria-label={menuOpen ? "Tutup menu" : "Buka menu"}
            aria-expanded={menuOpen}
          >
            <div className="relative h-3 w-5">
              <span
                className={`absolute left-0 h-[1.5px] w-5 bg-[var(--landing-text)] transition-all duration-300 ${
                  menuOpen
                    ? "top-1/2 -translate-y-1/2 rotate-45"
                    : "top-0"
                }`}
              />
              <span
                className={`absolute left-0 h-[1.5px] w-5 bg-[var(--landing-text)] transition-all duration-300 ${
                  menuOpen
                    ? "bottom-1/2 translate-y-1/2 -rotate-45"
                    : "bottom-0"
                }`}
              />
            </div>
          </button>
        </div>
      </nav>

      {/* Mobile fullscreen menu */}
      <div
        className={`fixed inset-0 z-40 flex flex-col bg-[var(--landing-bg)] transition-opacity duration-300 md:pointer-events-none md:hidden ${
          menuOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden={!menuOpen}
      >
        <div className="flex flex-1 flex-col justify-center gap-6 px-8 pt-20">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => handleAnchor(e, link.href)}
              className="font-[family-name:var(--font-landing-display)] text-3xl font-bold text-[var(--landing-text)]"
            >
              {link.label}
            </a>
          ))}

          <div className="h-px w-12 bg-black/10" />

          {session ? (
            <>
              <p className="text-sm text-[var(--landing-muted)]">
                Halo, {session.name}
              </p>
              <Link
                href={ROLE_DASHBOARD[session.role]}
                onClick={() => setMenuOpen(false)}
                className="font-[family-name:var(--font-landing-display)] text-3xl font-bold text-[var(--landing-accent)]"
              >
                Dashboard →
              </Link>
            </>
          ) : (
            <Link
              href="/login"
              onClick={() => setMenuOpen(false)}
              className="font-[family-name:var(--font-landing-display)] text-3xl font-bold text-[var(--landing-accent)]"
            >
              Login →
            </Link>
          )}
        </div>
      </div>
    </>
  );
}
