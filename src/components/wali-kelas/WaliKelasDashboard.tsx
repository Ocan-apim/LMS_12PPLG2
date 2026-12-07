"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Users,
  TrendingUp,
  Award,
  AlertTriangle,
  BookOpen,
  ArrowRight,
  Info,
  Loader2,
} from "lucide-react";
import type {
  WaliKelasAcademicDataset,
  ClassDashboardSummary,
} from "@/lib/wali-kelas-academic";
import {
  PeriodFilterBar,
  formatScoreValue,
  getScoreToneClass,
} from "@/components/wali-kelas/PeriodFilterBar";

type DashboardPayload = {
  homeroomClass: WaliKelasAcademicDataset["homeroomClass"];
  appliedFilters: WaliKelasAcademicDataset["appliedFilters"];
  availableAcademicYears: string[];
  availableSemesters: Array<"Ganjil" | "Genap">;
  dashboard: ClassDashboardSummary;
  gradingPolicy: WaliKelasAcademicDataset["gradingPolicy"];
};

const BUCKET_BAR_COLORS: Record<string, string> = {
  A: "bg-emerald-500",
  B: "bg-blue-500",
  C: "bg-amber-500",
  D: "bg-rose-500",
  incomplete: "bg-slate-300",
};

export function WaliKelasDashboard({
  initialData,
}: {
  initialData: DashboardPayload;
}) {
  const [data, setData] = useState<DashboardPayload>(initialData);
  const [academicYear, setAcademicYear] = useState(
    initialData.appliedFilters.academicYear
  );
  const [semester, setSemester] = useState(initialData.appliedFilters.semester);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fetchDashboard(nextYear: string, nextSemester: string) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (nextYear) params.set("academicYear", nextYear);
      if (nextSemester) params.set("semester", nextSemester);
      const res = await fetch(`/api/wali-kelas/dashboard?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal memuat data dashboard");
      }
      setData(json.data);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat data dashboard"
      );
    } finally {
      setLoading(false);
    }
  }

  const { dashboard, homeroomClass } = data;

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Dashboard Wali Kelas
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Ringkasan kondisi akademik rombel{" "}
            <span className="font-semibold text-slate-700">
              {homeroomClass.name}
            </span>{" "}
            secara menyeluruh.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/wali-kelas/students"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50/60 hover:text-blue-700"
          >
            Data Siswa
            <ArrowRight className="size-3.5" />
          </Link>
          <Link
            href="/wali-kelas/class-grades"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50/60 hover:text-blue-700"
          >
            Nilai Kelas
            <ArrowRight className="size-3.5" />
          </Link>
          <Link
            href="/wali-kelas/grades"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700"
          >
            Lihat Nilai Akademik
            <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>

      {/* Period Filter Bar */}
      <PeriodFilterBar
        rombelName={homeroomClass.name}
        grade={homeroomClass.grade}
        academicYear={academicYear}
        semester={semester}
        availableAcademicYears={data.availableAcademicYears}
        availableSemesters={data.availableSemesters}
        onAcademicYearChange={(val) => {
          setAcademicYear(val);
          void fetchDashboard(val, semester);
        }}
        onSemesterChange={(val) => {
          setSemester(val);
          void fetchDashboard(academicYear, val);
        }}
      />

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="relative grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-white/70 backdrop-blur-[1px]">
            <Loader2 className="size-6 animate-spin text-blue-600" />
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Total Siswa
            </span>
            <div className="grid size-9 place-items-center rounded-xl bg-blue-50 text-blue-600">
              <Users className="size-4.5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-extrabold text-slate-900">
            {dashboard.totalStudents}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {dashboard.studentsWithGrades} memiliki nilai •{" "}
            {dashboard.studentsWithoutGrades} belum ada nilai
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Rata-Rata Kelas
            </span>
            <div className="grid size-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
              <TrendingUp className="size-4.5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-extrabold text-slate-900">
            {dashboard.classAverage !== null
              ? formatScoreValue(dashboard.classAverage)
              : "Belum Ada"}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {dashboard.classAverage !== null
              ? `Skala 0–100 dari ${dashboard.studentsWithGrades} siswa ternilai`
              : "Belum ada penilaian yang dinilai"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Nilai Tertinggi
            </span>
            <div className="grid size-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
              <Award className="size-4.5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-extrabold text-emerald-700">
            {dashboard.highestResult
              ? formatScoreValue(dashboard.highestResult.score)
              : "—"}
          </div>
          <p className="mt-1 truncate text-xs text-slate-500">
            {dashboard.highestResult
              ? dashboard.highestResult.studentName
              : "Belum tersedia"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Nilai Terendah
            </span>
            <div className="grid size-9 place-items-center rounded-xl bg-amber-50 text-amber-600">
              <AlertTriangle className="size-4.5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-extrabold text-amber-700">
            {dashboard.lowestResult
              ? formatScoreValue(dashboard.lowestResult.score)
              : "—"}
          </div>
          <p className="mt-1 truncate text-xs text-slate-500">
            {dashboard.lowestResult
              ? dashboard.lowestResult.studentName
              : "Belum tersedia"}
          </p>
        </div>
      </div>

      {/* General Performance Summary Banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-sm text-blue-900">
        <Info className="mt-0.5 size-4.5 shrink-0 text-blue-600" />
        <div className="space-y-1">
          <p className="font-semibold">Ringkasan Performa Akademik</p>
          <p className="text-xs leading-relaxed text-blue-800/90">
            {dashboard.performanceNote} {data.gradingPolicy.calculationNote}
          </p>
        </div>
      </div>

      {/* Distribution & Per-Subject Overview */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Distribution */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <div className="mb-4">
            <h2 className="text-base font-bold text-slate-900">
              Distribusi Hasil Akademik
            </h2>
            <p className="text-xs text-slate-500">
              Sebaran capaian rata-rata siswa pada periode terpilih
            </p>
          </div>

          <div className="space-y-3.5">
            {dashboard.distribution.map((bucket) => (
              <div key={bucket.key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-slate-700">
                      {bucket.label}
                    </span>
                    <span className="ml-1.5 text-slate-400">
                      ({bucket.range})
                    </span>
                  </div>
                  <span className="font-semibold text-slate-700">
                    {bucket.count} siswa{" "}
                    <span className="font-normal text-slate-400">
                      ({bucket.percentage}%)
                    </span>
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      BUCKET_BAR_COLORS[bucket.key] || "bg-blue-500"
                    }`}
                    style={{ width: `${Math.min(100, bucket.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Per-Subject Overview */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Ringkasan Mata Pelajaran Rombel
              </h2>
              <p className="text-xs text-slate-500">
                Seluruh mata pelajaran yang diajarkan di {homeroomClass.name} (
                {dashboard.totalSubjects} mapel)
              </p>
            </div>
            <Link
              href="/wali-kelas/grades"
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Detail Nilai →
            </Link>
          </div>

          {dashboard.subjectSummaries.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-10 text-center">
              <BookOpen className="mb-2 size-8 text-slate-300" />
              <p className="text-sm font-medium text-slate-600">
                Belum ada mata pelajaran tercatat pada periode ini
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                Coba ubah filter Tahun Ajaran atau Semester di bagian atas untuk
                melihat data periode lainnya.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="pb-2.5 pr-3">Mata Pelajaran</th>
                    <th className="pb-2.5 px-2 text-center">Tugas</th>
                    <th className="pb-2.5 px-2 text-center">Kuis</th>
                    <th className="pb-2.5 px-2 text-center">Rata-Rata</th>
                    <th className="pb-2.5 pl-2 text-right">Siswa Ternilai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dashboard.subjectSummaries.map((subj) => (
                    <tr key={subj.subjectId} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-slate-800">
                          {subj.subjectName}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {subj.teacherName}
                        </div>
                      </td>
                      <td className="px-2 py-3 text-center font-medium text-slate-700">
                        {formatScoreValue(subj.assignmentAverage)}
                      </td>
                      <td className="px-2 py-3 text-center font-medium text-slate-700">
                        {formatScoreValue(subj.quizAverage)}
                      </td>
                      <td className="px-2 py-3 text-center">
                        <span
                          className={`inline-flex min-w-[3.2rem] justify-center rounded-lg border px-2 py-0.5 text-xs font-semibold ${getScoreToneClass(
                            subj.assessmentAverage
                          )}`}
                        >
                          {subj.assessmentAverage !== null
                            ? formatScoreValue(subj.assessmentAverage)
                            : "Belum"}
                        </span>
                      </td>
                      <td className="py-3 pl-2 text-right text-slate-500">
                        {subj.gradedStudentCount}/{subj.totalStudentCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
