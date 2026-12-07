"use client";

import gsap from "gsap";
import { useEffect, useRef, type ReactNode } from "react";

type TextRevealProps = {
  children: ReactNode;
  className?: string;
  delay?: number;
  stagger?: number;
  duration?: number;
};

/**
 * GSAP-powered line-by-line reveal animation.
 * Wrap each line in a <RevealLine> child. The wrapper observes
 * its own intersection and animates all [data-reveal-line]
 * elements with a staggered translateY + opacity entrance.
 */
export function TextReveal({
  children,
  className = "",
  delay = 0,
  stagger = 0.1,
  duration = 0.85,
}: TextRevealProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const lines = gsap.utils.toArray<HTMLElement>(
      el.querySelectorAll("[data-reveal-line]")
    );
    if (!lines.length) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (prefersReducedMotion) {
      gsap.set(lines, { yPercent: 0, opacity: 1 });
      return;
    }

    gsap.set(lines, { yPercent: 110, opacity: 0 });

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          gsap.to(lines, {
            yPercent: 0,
            opacity: 1,
            duration,
            stagger,
            delay,
            ease: "power3.out",
          });
          observer.disconnect();
        }
      },
      { threshold: 0.15 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [delay, stagger, duration]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/**
 * A single line inside a TextReveal block.
 * Renders an overflow-hidden wrapper so the text can slide up from below.
 */
export function RevealLine({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`block overflow-hidden ${className}`}>
      <span data-reveal-line className="block will-change-transform">
        {children}
      </span>
    </span>
  );
}
