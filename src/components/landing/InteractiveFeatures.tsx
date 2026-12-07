"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  Layers,
  MessageSquare,
  Paperclip,
  Plus,
} from "lucide-react";
import { ScrollReveal } from "./ScrollReveal";

/* ── Small shared mockup pieces (illustrative sample data only) ── */

function MockCard({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-[0_10px_40px_-12px_rgba(17,17,17,0.18)] ring-1 ring-black/[0.05]">
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="font-[family-name:var(--font-landing-display)] text-sm font-bold text-[var(--landing-text)]">
          {title}
        </p>
        {badge}
      </div>
      {children}
    </div>
  );
}

function Pill({
  children,
  tone = "slate",
}: {
  children: ReactNode;
  tone?: "slate" | "green" | "blue" | "amber";
}) {
  const tones = {
    slate: "bg-slate-100 text-slate-600",
    green: "bg-emerald-50 text-emerald-700",
    blue: "bg-[#e8edff] text-[var(--landing-accent)]",
    amber: "bg-amber-50 text-amber-700",
  };
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[10px] font-bold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

function ReadOnlyBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">
      <Eye className="size-3" /> Hanya lihat
    </span>
  );
}

/* ── Per-feature mockups ── */

function ClassroomMockup() {
  const rows = [
    { icon: FileText, text: "Materi baru: Bab 3 — Fungsi", tag: "Materi", tone: "blue" },
    { icon: Paperclip, text: "Tugas: Latihan Soal Halaman 42", tag: "Tugas", tone: "amber" },
    { icon: Clock, text: "Kuis: Ulangan Harian 2", tag: "Quiz", tone: "green" },
  ] as const;
  return (
    <MockCard title="Kelas Mapel" badge={<Pill tone="blue">3 aktivitas</Pill>}>
      <div className="mb-4 flex gap-2">
        {["Matematika", "B. Indonesia", "Produktif"].map((s, i) => (
          <span
            key={s}
            className={`rounded-lg px-2.5 py-1.5 text-[10px] font-semibold ${
              i === 0
                ? "bg-[var(--landing-accent)] text-white"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {s}
          </span>
        ))}
      </div>
      <ul className="space-y-2">
        {rows.map(({ icon: Icon, text, tag, tone }) => (
          <li
            key={text}
            className="flex items-center gap-3 rounded-xl bg-[#f7f7f3] p-3 text-xs"
          >
            <Icon className="size-4 shrink-0 text-slate-400" />
            <span className="flex-1 font-medium text-slate-800">{text}</span>
            <Pill tone={tone}>{tag}</Pill>
          </li>
        ))}
      </ul>
    </MockCard>
  );
}

function TugasMockup() {
  return (
    <MockCard title="Latihan Soal Halaman 42" badge={<Pill tone="amber">Tugas</Pill>}>
      <div className="flex items-center justify-between rounded-xl bg-[#f7f7f3] p-3 text-xs">
        <span className="font-medium text-slate-800">Status pengumpulan</span>
        <Pill tone="green">Dikumpulkan</Pill>
      </div>
      <div className="mt-3 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 p-3 text-xs">
        <Paperclip className="size-4 text-[var(--landing-accent)]" />
        <span className="flex-1 truncate font-medium text-slate-800">
          jawaban-latihan.pdf
        </span>
        <span className="text-slate-400">240 KB</span>
      </div>
      <div className="mt-3 rounded-xl bg-[#e8edff] p-3 text-xs">
        <p className="font-bold text-[var(--landing-accent)]">Penilaian guru</p>
        <p className="mt-1 text-slate-700">Nilai 88 — Pengerjaan rapi, perhatikan langkah akhir.</p>
      </div>
    </MockCard>
  );
}

function QuizMockup() {
  return (
    <MockCard
      title="Ulangan Harian 2"
      badge={
        <span className="inline-flex items-center gap-1 rounded-full bg-[#111] px-2.5 py-1 text-[10px] font-bold text-white">
          <Clock className="size-3" /> 12:30
        </span>
      }
    >
      <p className="text-xs font-semibold text-slate-800">
        2. Berapakah hasil dari 3 × (4 + 2)?
      </p>
      <div className="mt-3 space-y-2">
        {["12", "18", "24", "9"].map((opt, i) => (
          <div
            key={opt}
            className={`flex items-center gap-3 rounded-xl border p-2.5 text-xs ${
              i === 1
                ? "border-[var(--landing-accent)] bg-[#e8edff] font-semibold text-[var(--landing-accent)]"
                : "border-slate-200 text-slate-700"
            }`}
          >
            <span
              className={`grid size-5 place-items-center rounded-full text-[10px] font-bold ${
                i === 1 ? "bg-[var(--landing-accent)] text-white" : "bg-slate-100"
              }`}
            >
              {"ABCD"[i]}
            </span>
            {opt}
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between rounded-xl bg-[#f7f7f3] p-3 text-xs">
        <span className="text-slate-500">Skor otomatis</span>
        <span className="font-bold text-slate-800">80 / 100</span>
      </div>
    </MockCard>
  );
}

function PenilaianMockup() {
  const rows = [
    { name: "Latihan Soal Hal. 42", kind: "Tugas", score: 88 },
    { name: "Ulangan Harian 2", kind: "Quiz", score: 80 },
    { name: "Laporan Praktik", kind: "Tugas", score: 92 },
  ];
  return (
    <MockCard title="Nilai & Feedback" badge={<Pill tone="green">Terhubung</Pill>}>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li
            key={r.name}
            className="flex items-center justify-between rounded-xl bg-[#f7f7f3] p-3 text-xs"
          >
            <div>
              <p className="font-medium text-slate-800">{r.name}</p>
              <p className="text-[10px] text-slate-400">{r.kind}</p>
            </div>
            <span className="text-sm font-bold text-slate-900">{r.score}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2 rounded-xl bg-[#e8edff] p-3 text-xs text-slate-700">
        <MessageSquare className="mt-0.5 size-4 shrink-0 text-[var(--landing-accent)]" />
        Feedback guru tampil di samping setiap hasil.
      </div>
    </MockCard>
  );
}

function GuruMockup() {
  const items = [
    { icon: Layers, text: "Kelola Kelas Mapel" },
    { icon: Paperclip, text: "Publikasikan Tugas" },
    { icon: Clock, text: "Publikasikan Quiz / Ulangan" },
    { icon: CheckCircle2, text: "Periksa & nilai pengumpulan" },
  ];
  return (
    <MockCard
      title="Dashboard Guru"
      badge={
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--landing-accent)] px-2.5 py-1 text-[10px] font-bold text-white">
          <Plus className="size-3" /> Buat
        </span>
      }
    >
      <ul className="space-y-2">
        {items.map(({ icon: Icon, text }) => (
          <li
            key={text}
            className="flex items-center gap-3 rounded-xl bg-[#f7f7f3] p-3 text-xs font-medium text-slate-800"
          >
            <Icon className="size-4 text-[var(--landing-accent)]" />
            {text}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center justify-between text-[10px] text-slate-500">
        <span>5 pengumpulan menunggu penilaian</span>
        <Pill tone="amber">Perlu dinilai</Pill>
      </div>
    </MockCard>
  );
}

function KurikulumMockup() {
  const rows = [
    { kelas: "X PPLG 1", mapel: "Matematika", avg: 82 },
    { kelas: "XI PPLG 2", mapel: "Produktif", avg: 85 },
    { kelas: "XII TKJ 1", mapel: "B. Indonesia", avg: 79 },
  ];
  return (
    <MockCard title="Pemantauan Akademik" badge={<ReadOnlyBadge />}>
      <div className="grid grid-cols-[1.1fr_1.2fr_auto] gap-x-3 gap-y-2 text-xs">
        <span className="text-[10px] font-bold uppercase text-slate-400">Kelas</span>
        <span className="text-[10px] font-bold uppercase text-slate-400">Mapel</span>
        <span className="text-right text-[10px] font-bold uppercase text-slate-400">
          Rata-rata
        </span>
        {rows.map((r) => (
          <div key={r.kelas} className="contents">
            <span className="font-medium text-slate-800">{r.kelas}</span>
            <span className="text-slate-600">{r.mapel}</span>
            <span className="text-right font-bold text-slate-900">{r.avg}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-2 rounded-xl bg-[#f7f7f3] p-3 text-xs text-slate-600">
        <FileText className="size-4 text-slate-400" /> Laporan nilai &amp; rekap
      </div>
    </MockCard>
  );
}

function KepsekMockup() {
  const bars = [62, 74, 68, 86, 80, 92];
  return (
    <MockCard title="Ringkasan Sekolah" badge={<ReadOnlyBadge />}>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          ["Kelas", "24"],
          ["Mapel", "18"],
          ["Rata-rata", "82"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-[#f7f7f3] p-3">
            <p className="text-lg font-bold text-slate-900">{value}</p>
            <p className="text-[10px] text-slate-500">{label}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 flex h-24 items-end gap-2 rounded-xl bg-[#f7f7f3] p-3">
        {bars.map((h, i) => (
          <span
            key={i}
            className="flex-1 rounded-t-md bg-[var(--landing-accent)]/80"
            style={{ height: `${h}%` }}
          />
        ))}
      </div>
      <p className="mt-2 text-[10px] text-slate-400">
        Perkembangan hasil belajar (contoh ilustrasi)
      </p>
    </MockCard>
  );
}

/* ── Feature data ── */

type Feature = {
  id: string;
  label: string;
  title: string;
  description: string;
  points?: string[];
  mockup: ReactNode;
};

const features: Feature[] = [
  {
    id: "classroom",
    label: "Classroom",
    title: "Semua kelas dalam satu tempat.",
    description:
      "Siswa dapat membuka Kelas Mapel dan melihat materi, tugas, serta quiz terbaru dalam satu ruang belajar yang rapi.",
    mockup: <ClassroomMockup />,
  },
  {
    id: "tugas",
    label: "Tugas",
    title: "Kelola tugas tanpa kehilangan arah.",
    description:
      "Guru membagikan tugas, siswa mengumpulkan pekerjaannya, lalu guru memeriksa dan memberi penilaian.",
    mockup: <TugasMockup />,
  },
  {
    id: "quiz",
    label: "Quiz",
    title: "Ulangan dan kuis yang terintegrasi.",
    description:
      "Siswa menjawab langsung di Learnix. Waktu dan pengiriman jawaban diatur oleh Learnix, dan hasil dihitung otomatis bila didukung.",
    mockup: <QuizMockup />,
  },
  {
    id: "penilaian",
    label: "Penilaian",
    title: "Penilaian yang terhubung dengan pembelajaran.",
    description:
      "Nilai, pengumpulan, dan feedback guru tetap terhubung dengan aktivitas belajar yang dinilai.",
    mockup: <PenilaianMockup />,
  },
  {
    id: "guru",
    label: "Guru",
    title: "Semua yang Guru butuhkan untuk mengajar.",
    description:
      "Kelola Kelas Mapel, publikasikan Tugas dan Quiz/Ulangan, periksa pengumpulan, beri nilai, dan berikan feedback.",
    mockup: <GuruMockup />,
  },
  {
    id: "kurikulum",
    label: "Kurikulum",
    title: "Pemantauan akademik yang terarah.",
    description:
      "Pantau kelas, mata pelajaran, aktivitas pembelajaran, nilai, perkembangan akademik, dan laporan — hanya untuk dilihat.",
    mockup: <KurikulumMockup />,
  },
  {
    id: "kepsek",
    label: "Kepsek",
    title: "Melihat perkembangan pembelajaran sekolah.",
    description:
      "Kepala sekolah mendapat gambaran tingkat tinggi tentang aktivitas dan hasil akademik — hanya untuk dilihat.",
    mockup: <KepsekMockup />,
  },
];

/* ── Section ── */

export function InteractiveFeatures() {
  const [active, setActive] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const feature = features[active];

  function select(index: number) {
    setActive(index);
    tabRefs.current[index]?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }

  function onKeyDown(e: React.KeyboardEvent, index: number) {
    let next = index;
    if (e.key === "ArrowRight") next = (index + 1) % features.length;
    else if (e.key === "ArrowLeft")
      next = (index - 1 + features.length) % features.length;
    else return;
    e.preventDefault();
    select(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <section
      id="features"
      className="scroll-mt-24 bg-[var(--landing-bg)] px-5 py-20 md:px-8 md:py-28 lg:px-12"
    >
      <ScrollReveal className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-xl text-center">
          <h2 className="font-[family-name:var(--font-landing-display)] text-3xl font-bold tracking-[-0.03em] text-[var(--landing-text)] md:text-4xl">
            Satu platform untuk seluruh pembelajaran
          </h2>
          <p className="mt-4 text-sm leading-6 text-[var(--landing-muted)]">
            Pilih fitur untuk melihat bagaimana Learnix bekerja.
          </p>
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Fitur Learnix"
          className="no-scrollbar mt-10 flex gap-1 overflow-x-auto rounded-full border border-black/[0.08] bg-white/60 p-1.5 md:justify-between"
        >
          {features.map((f, i) => (
            <button
              key={f.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              id={`feature-tab-${f.id}`}
              role="tab"
              type="button"
              aria-selected={i === active}
              aria-controls="feature-panel"
              tabIndex={i === active ? 0 : -1}
              onClick={() => select(i)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`shrink-0 rounded-full px-5 py-3 text-sm font-semibold transition-all duration-300 md:flex-1 md:px-4 ${
                i === active
                  ? "bg-[var(--landing-text)] text-white shadow-sm"
                  : "text-[var(--landing-text)] hover:bg-black/[0.05]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Panel */}
        <div className="relative mt-8">
          {/* decorative stacked cards */}
          <div
            aria-hidden="true"
            className="absolute inset-x-6 -bottom-3 top-6 rounded-[2rem] bg-[#dfe5ff]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-12 -bottom-6 top-10 rounded-[2rem] bg-[#eef1ff]"
          />

          <div
            id="feature-panel"
            role="tabpanel"
            aria-labelledby={`feature-tab-${feature.id}`}
            className="relative overflow-hidden rounded-[2rem] bg-[#ebebe3] p-4 md:p-6"
          >
            <div
              key={feature.id}
              className="animate-feature-in grid items-center gap-6 md:gap-10 lg:grid-cols-[0.9fr_1.1fr]"
            >
              <div className="px-2 py-4 md:px-6 lg:py-8">
                <p className="inline-flex items-center gap-2 text-sm italic text-[var(--landing-muted)]">
                  <GraduationCap className="size-4" />
                  {feature.label}
                </p>
                <h3 className="mt-4 font-[family-name:var(--font-landing-display)] text-3xl font-bold leading-tight tracking-[-0.03em] text-[var(--landing-text)] md:text-4xl">
                  {feature.title}
                </h3>
                <p className="mt-5 max-w-md text-base leading-7 text-[var(--landing-muted)]">
                  {feature.description}
                </p>
              </div>

              <div className="grid min-h-[22rem] place-items-center rounded-3xl bg-white/70 p-4 md:p-8">
                {feature.mockup}
              </div>
            </div>
          </div>
        </div>
        <div className="h-6" aria-hidden="true" />
      </ScrollReveal>
    </section>
  );
}
