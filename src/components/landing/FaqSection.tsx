"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { ScrollReveal } from "./ScrollReveal";

const faqs = [
  {
    q: "Apa itu Learnix?",
    a: "Learnix adalah platform pembelajaran (LMS) sekolah yang menghubungkan kelas, tugas, quiz, penilaian, dan pemantauan akademik dalam satu tempat.",
  },
  {
    q: "Siapa saja yang dapat menggunakan Learnix?",
    a: "Learnix digunakan oleh Siswa, Guru, Kurikulum, dan Kepala Sekolah, dengan Admin yang mengelola pengguna dan data sekolah. Setiap peran melihat tampilan sesuai hak aksesnya.",
  },
  {
    q: "Apa yang dapat dilakukan Guru di Learnix?",
    a: "Guru dapat mengelola Kelas Mapel, mempublikasikan Tugas dan Quiz/Ulangan, memeriksa pengumpulan, memberi nilai, serta memberikan feedback.",
  },
  {
    q: "Apakah Siswa dapat mengumpulkan tugas melalui Learnix?",
    a: "Ya. Siswa dapat membuka Tugas dari kelasnya, mengumpulkan pekerjaan (termasuk file), lalu melihat nilai dan feedback dari guru.",
  },
  {
    q: "Apakah Siswa dapat mengerjakan kuis langsung di Learnix?",
    a: "Ya. Quiz dikerjakan langsung di Learnix tanpa mengunggah file. Waktu dan pengiriman jawaban diatur oleh Learnix, dan hasil dihitung otomatis bila didukung.",
  },
  {
    q: "Apakah Kurikulum dapat mengubah nilai?",
    a: "Tidak. Kurikulum hanya memantau kelas, mata pelajaran, aktivitas, nilai, dan laporan. Peran ini tidak dapat mengubah nilai, tugas, quiz, pengumpulan, maupun komentar.",
  },
  {
    q: "Apakah Kepsek dapat mengubah data pembelajaran?",
    a: "Tidak. Kepala Sekolah mendapat gambaran perkembangan pembelajaran dan hasil akademik sekolah dalam mode hanya-lihat.",
  },
];

export function FaqSection() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="scroll-mt-24 bg-[var(--landing-bg)] px-5 py-20 md:px-8 md:py-28 lg:px-12"
    >
      <ScrollReveal className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div>
          <h2 className="font-[family-name:var(--font-landing-display)] text-3xl font-bold leading-tight tracking-[-0.03em] text-[var(--landing-text)] md:text-4xl">
            Pertanyaan yang sering diajukan
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-6 text-[var(--landing-muted)]">
            Hal-hal praktis seputar penggunaan Learnix di sekolah.
          </p>
        </div>

        <div className="divide-y divide-black/10 border-y border-black/10">
          {faqs.map((item, i) => {
            const isOpen = open === i;
            return (
              <div key={item.q}>
                <h3>
                  <button
                    type="button"
                    id={`faq-trigger-${i}`}
                    aria-expanded={isOpen}
                    aria-controls={`faq-panel-${i}`}
                    onClick={() => setOpen(isOpen ? null : i)}
                    className="flex w-full items-center justify-between gap-6 py-5 text-left font-[family-name:var(--font-landing-display)] text-base font-semibold text-[var(--landing-text)] md:text-lg"
                  >
                    {item.q}
                    <ChevronDown
                      className={`size-5 shrink-0 text-[var(--landing-muted)] transition-transform duration-300 ${
                        isOpen ? "rotate-180 text-[var(--landing-accent)]" : ""
                      }`}
                    />
                  </button>
                </h3>
                <div
                  id={`faq-panel-${i}`}
                  role="region"
                  aria-labelledby={`faq-trigger-${i}`}
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                    isOpen
                      ? "grid-rows-[1fr] opacity-100"
                      : "grid-rows-[0fr] opacity-0"
                  }`}
                >
                  <div className="overflow-hidden">
                    <p className="pb-5 pr-10 text-sm leading-7 text-[var(--landing-muted)]">
                      {item.a}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </ScrollReveal>
    </section>
  );
}
