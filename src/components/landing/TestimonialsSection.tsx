import { ScrollReveal } from "./ScrollReveal";
import { TestimonialCarousel } from "./TestimonialCarousel";

export function TestimonialsSection() {
  return (
    <section id="testimonials" className="scroll-mt-24 bg-black py-24">
      <ScrollReveal className="mx-auto grid max-w-7xl gap-12 px-6 lg:grid-cols-[0.7fr_1.8fr]">
        <div>
          <h2 className="font-[family-name:var(--font-landing-display)] text-3xl font-extrabold text-white">
            Apa Kata Mereka?
          </h2>
          <p className="mt-6 text-sm leading-6 text-white/60">
            Cerita dari guru, siswa, dan pengelola sekolah tentang pengalaman belajar yang lebih terarah dan terhubung bersama Learnix.
          </p>
        </div>
        <TestimonialCarousel />
      </ScrollReveal>
    </section>
  );
}
