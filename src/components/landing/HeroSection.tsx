import { TextReveal, RevealLine } from "./TextReveal";
import { ScrollReveal } from "./ScrollReveal";
import { ArrowLink } from "./ArrowLink";
import Image from "next/image";

export function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-[var(--landing-bg)] px-5 pb-24 pt-28 md:px-8 md:pb-32 md:pt-36 lg:px-12 lg:pb-40 lg:pt-40">
      <div className="mx-auto grid max-w-7xl items-start gap-16 lg:grid-cols-[1.1fr_0.9fr]">
        {/* ── Text Column ── */}
        <div>
          {/* Eyebrow label */}
          <ScrollReveal className="mb-8">
            <span className="inline-flex items-center gap-2.5 font-[family-name:var(--font-landing-display)] text-xs font-medium uppercase tracking-[0.2em] text-[var(--landing-muted)]">
              <span className="inline-block size-1.5 rounded-full bg-[var(--landing-accent)]" />
              Learnix 2026
            </span>
          </ScrollReveal>

          {/* Hero heading */}
          <TextReveal>
            <h1 className="font-[family-name:var(--font-landing-display)] text-[clamp(3rem,10vw,9.5rem)] font-bold leading-[0.88] tracking-[-0.04em] text-[var(--landing-text)]">
              <RevealLine>LEARNING</RevealLine>
              <RevealLine>WITHOUT</RevealLine>
              <RevealLine>
                LIMITS
                <span className="text-[var(--landing-accent)]">.</span>
              </RevealLine>
            </h1>
          </TextReveal>

          {/* Supporting copy */}
          <ScrollReveal delay={500} className="mt-8 max-w-md">
            <p className="text-base leading-relaxed text-[var(--landing-muted)] md:text-lg">
              Platform belajar modern untuk sekolah Anda. Kelas, tugas, kuis,
              dan nilai terhubung dalam satu tempat.
            </p>
          </ScrollReveal>

          {/* CTA */}
          <ScrollReveal delay={700} className="mt-10">
            <ArrowLink href="/login">ENTER LEARNIX</ArrowLink>
          </ScrollReveal>
        </div>

        {/* Hero illustration (public/heroLanding.png) */}
        <ScrollReveal delay={400} className="relative lg:pt-12">
          <Image
            src="/heroLanding.png"
            alt="Empat siswa memegang buku, tablet, dan alat belajar"
            width={1024}
            height={683}
            priority
            sizes="(min-width: 1024px) 40vw, 100vw"
            className="mx-auto h-auto w-full max-w-xl lg:max-w-none"
          />
        </ScrollReveal>
      </div>
    </section>
  );
}
