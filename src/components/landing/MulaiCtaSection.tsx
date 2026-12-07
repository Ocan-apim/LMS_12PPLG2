"use client";

import gsap from "gsap";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ScrollReveal } from "./ScrollReveal";

/* ── Layer Config ── */

const layers = [
  { color: "#1A30AA", x: -3, y: 12, rotation: 1.5, skew: 2, speed: 4.2 },
  { color: "#2040CC", x: 2, y: -10, rotation: -1, skew: -1.5, speed: 3.6 },
  { color: "#3155FF", x: 0, y: 8, rotation: 0.8, skew: 1, speed: 5 },
  { color: "#4A6FFF", x: -2, y: -15, rotation: -1.8, skew: -2.5, speed: 3 },
  { color: "#6B8BFF", x: 3, y: 10, rotation: 1.2, skew: 1.8, speed: 4.8 },
];

/* ── Mulai CTA Section ── */

export function MulaiCtaSection() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (prefersReducedMotion) return;

    const layerEls = gsap.utils.toArray<HTMLElement>(
      el.querySelectorAll("[data-mulai-layer]")
    );

    const tweens = layerEls.map((layerEl, i) => {
      const config = layers[i];
      return gsap.to(layerEl, {
        y: config.y,
        x: config.x,
        rotation: config.rotation,
        skewX: config.skew,
        duration: config.speed,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
      });
    });

    return () => {
      tweens.forEach((t) => t.kill());
    };
  }, []);

  return (
    <section className="relative overflow-hidden bg-[var(--landing-bg)] px-5 py-32 md:py-48 lg:py-56">
      <Link
        href="/login"
        className="group block"
        aria-label="Masuk ke Learnix"
      >
        <div className="mx-auto max-w-7xl">
          {/* Layered "Mulai" Typography */}
          <div
            ref={containerRef}
            className="relative flex items-center justify-center"
            style={{ height: "clamp(10rem, 25vw, 22rem)" }}
          >
            {layers.map((layer, i) => (
              <span
                key={i}
                data-mulai-layer
                className="absolute select-none font-[family-name:var(--font-landing-display)] font-bold italic leading-none will-change-transform"
                style={{
                  color: layer.color,
                  fontSize: "clamp(6rem, 20vw, 18rem)",
                  opacity: i === 2 ? 1 : 0.3 + i * 0.1,
                  zIndex: i,
                }}
              >
                Mulai
              </span>
            ))}
          </div>

          {/* Supporting text */}
          <ScrollReveal delay={200} className="mt-8 text-center">
            <p className="text-base text-[var(--landing-muted)] md:text-lg">
              Siap memulai pembelajaran yang lebih terhubung?
            </p>
            <span className="mt-6 inline-flex items-center gap-2 rounded-full bg-[var(--landing-accent)] px-8 py-3.5 text-sm font-bold uppercase tracking-[0.08em] text-white shadow-[0_14px_30px_-12px_rgba(49,85,255,0.7)] transition-all duration-300 group-hover:gap-3 group-hover:bg-[#2845dd]">
              MULAI
              <span
                aria-hidden="true"
                className="inline-block transition-transform duration-300 group-hover:translate-x-1.5"
              >
                →
              </span>
            </span>
          </ScrollReveal>
        </div>
      </Link>
    </section>
  );
}
