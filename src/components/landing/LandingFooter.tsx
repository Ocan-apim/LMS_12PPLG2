import Link from "next/link";
import {
  MessageCircle,
  Share2,
  Rss,
  MapPin,
  Phone,
  Mail,
  ExternalLink,
} from "lucide-react";
import { ScrollReveal } from "./ScrollReveal";

export function LandingFooter() {
  return (
    <footer className="bg-[var(--landing-bg-dark)] px-5 pb-8 pt-16 md:px-8 md:pt-20 lg:px-12">
      <ScrollReveal className="mx-auto grid max-w-7xl gap-8 md:grid-cols-12">
        {/* Col 1: Brand & Desc */}
        <div className="md:col-span-4 lg:col-span-3">
          <Link
            href="/"
            className="font-[family-name:var(--font-landing-display)] text-lg font-bold text-[var(--landing-accent)]"
          >
            Learnix LMS
          </Link>
          <p className="mt-3 text-xs font-bold uppercase tracking-wider text-white/80">
            SMK CITRA NEGARA DEPOK
          </p>
          <p className="mt-2 text-xs leading-5 text-white/40">
            Platform manajemen pembelajaran cerdas yang dirancang untuk
            mendukung kegiatan belajar mengajar siswa dan guru di SMK Citra
            Negara Depok.
          </p>
          <div className="mt-6 flex gap-2.5">
            {[MessageCircle, Share2, Rss].map((Icon, index) => (
              <span
                key={index}
                className="grid size-8 place-items-center rounded-full bg-white/10 text-white/50 transition hover:text-[var(--landing-accent)]"
              >
                <Icon className="size-4" />
              </span>
            ))}
          </div>
        </div>

        {/* Col 2: Navigasi */}
        <div className="md:col-span-4 lg:col-span-2">
          <p className="text-xs font-bold uppercase tracking-wider text-white/25">
            NAVIGASI
          </p>
          <div className="mt-4 space-y-2.5 text-xs text-white/50">
            <p>
              <a href="#beranda" className="transition hover:text-white">
                Beranda
              </a>
            </p>
            <p>
              <a href="#features" className="transition hover:text-white">
                Fitur Unggulan
              </a>
            </p>
            <p>
              <a href="#roles" className="transition hover:text-white">
                Alur Peran
              </a>
            </p>
            <p>
              <a href="#testimonials" className="transition hover:text-white">
                Testimonial
              </a>
            </p>
            <p>
              <Link
                href="/login"
                className="font-semibold text-[var(--landing-accent)] transition hover:text-white"
              >
                Halaman Masuk
              </Link>
            </p>
          </div>
        </div>

        {/* Col 3: Portal Login */}
        <div className="md:col-span-4 lg:col-span-2">
          <p className="text-xs font-bold uppercase tracking-wider text-white/25">
            PORTAL LOGIN
          </p>
          <div className="mt-4 space-y-2.5 text-xs text-white/50">
            <p>
              <Link href="/login/siswa" className="transition hover:text-white">
                Portal Siswa
              </Link>
            </p>
            <p>
              <Link href="/login/guru" className="transition hover:text-white">
                Portal Guru
              </Link>
            </p>
            <p>
              <Link href="/login/admin" className="transition hover:text-white">
                Administrator
              </Link>
            </p>
            <p>
              <Link href="/login/admin/kurikulum" className="transition hover:text-white">
                Kurikulum
              </Link>
            </p>
            <p>
              <Link href="/login/admin/kepsek" className="transition hover:text-white">
                Kepala Sekolah
              </Link>
            </p>
          </div>
        </div>

        {/* Col 4: Kontak Kami */}
        <div className="md:col-span-6 lg:col-span-3">
          <p className="text-xs font-bold uppercase tracking-wider text-white/25">
            KONTAK KAMI
          </p>
          <div className="mt-4 space-y-3 text-xs text-white/50">
            <div className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 size-4 shrink-0 text-[var(--landing-accent)]" />
              <span className="leading-relaxed">
                <strong className="text-white/80">
                  SMK Citra Negara Depok
                </strong>
                <br />
                Jl. Tanah Baru No. 128, RT 002/RW 003, Kel. Beji, Kec. Beji,
                Kota Depok, Jawa Barat 16421
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <Phone className="size-4 shrink-0 text-[var(--landing-accent)]" />
              <span>(021) 775 8852 / +62 812-8228-4747</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Mail className="size-4 shrink-0 text-[var(--landing-accent)]" />
              <span>info@smkcitranegara.sch.id</span>
            </div>
          </div>
        </div>

        {/* Col 5: Lokasi Sekolah */}
        <div className="flex flex-col items-start md:col-span-6 md:items-end lg:col-span-2">
          <div className="w-full max-w-[210px]">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-white/25">
              LOKASI SEKOLAH
            </p>
            <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-white/10 bg-white/5 shadow-xs">
              <iframe
                title="Peta Lokasi SMK Citra Negara Depok"
                src="https://maps.google.com/maps?q=SMK+Citra+Negara+Depok,+Jl.+Tanah+Baru+No.128,+Beji,+Kota+Depok&t=&z=15&ie=UTF8&iwloc=&output=embed"
                className="h-full w-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
            <a
              href="https://maps.google.com/?q=SMK+Citra+Negara+Depok"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--landing-accent)] hover:underline"
            >
              Buka di Google Maps <ExternalLink className="size-3" />
            </a>
          </div>
        </div>
      </ScrollReveal>

      {/* Bottom bar */}
      <div className="mx-auto flex max-w-7xl flex-col gap-4 border-t border-white/[0.06] px-6 py-6 text-xs text-white/25 md:flex-row md:justify-between">
        <p>© 2026 Learnix LMS. All rights reserved.</p>
        <div className="flex gap-8">
          <a href="#">Privacy Policy</a>
          <a href="#">Terms of Service</a>
          <a href="#">Cookie Policy</a>
        </div>
      </div>
    </footer>
  );
}
