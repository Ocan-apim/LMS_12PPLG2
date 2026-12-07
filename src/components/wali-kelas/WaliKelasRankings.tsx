"use client";

import { useState } from "react";
import {
  Trophy,
  AlertTriangle,
  Info,
  Users,
  BookOpen,
  CheckCircle2,
  Clock,
  Loader2,
} from "lucide-react";
import type {
  WaliKelasAcademicDataset,
  RankingData,
  SubjectSummaryRecord,
} from "@/lib/wali-kelas-academic";
import {
  PeriodFilterBar,
  formatScoreValue,
  getScoreToneClass,
} from "@/components/wali-kelas/PeriodFilterBar";

type RankingsPayload = {
  homeroomClass: WaliKelasAcademicDataset["homeroomClass"];
  appliedFilters: WaliKelasAcademicDataset["appliedFilters"];
  availableAcademicYears: string[];
  availableSemesters: Array<"Ganjil" | "Genap">;
  subjects: SubjectSummaryRecord[];
  rankings: RankingData;
  gradingPolicy: WaliKelasAcademicDataset["gradingPolicy"];
};

export function WaliKelasRankings({
  initialData,
}: {
  initialData: RankingsPayload;
}) {
  const [data, setData] = useState<RankingsPayload>(initialData);
  const [academicYear, setAcademicYear] = useState(
    initialData.appliedFilters.academicYear
  );
  const [semester, setSemester] = useState(initialData.appliedFilters.semester);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fetchRankings(nextYear: string, nextSemester: string) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (nextYear) params.set("academicYear", nextYear);
      if (nextSemester) params.set("semester", nextSemester);
      const res = await fetch(`/api/wali-kelas/rankings?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal memuat data peringkat");
      }
      setData(json.data);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat data peringkat"
      );
    } finally {
      setLoading(false);
    }
  }

  const { rankings, homeroomClass } = data;

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Peringkat Siswa
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Pemeringkatan akademik siswa rombel{" "}
          <span className="font-semibold text-slate-700">
            {homeroomClass.name}
          </span>{" "}
          berdasarkan rata-rata nilai akhir resmi seluruh mata pelajaran.
        </p>
      </div>

      {/* Period Filter */}
      <PeriodFilterBar
        rombelName={homeroomClass.name}
        grade={homeroomClass.grade}
        academicYear={academicYear}
        semester={semester}
        availableAcademicYears={data.availableAcademicYears}
        availableSemesters={data.availableSemesters}
        onAcademicYearChange={(val) => {
          setAcademicYear(val);
          void fetchRankings(val, semester);
        }}
        onSemesterChange={(val) => {
          setSemester(val);
          void fetchRankings(academicYear, val);
        }}
      />

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Data-Readiness Status Banner */}
      {!rankings.officialFinalGradesSupported && (
        <div className="flex items-start gap-3.5 rounded-2xl border border-amber-200 bg-amber-50/80 p-5 text-amber-950">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" />
          <div className="space-y-1.5">
            <h2 className="text-sm font-bold">
              Data Nilai Akhir Resmi Belum Tersedia untuk Pemeringkatan
            </h2>
            <p className="text-xs leading-relaxed text-amber-900/90">
              {rankings.readinessReason}
            </p>
            <p className="text-xs text-amber-900/80">
              <span className="font-semibold">Aturan Seri (Tie-Handling):</span>{" "}
              {rankings.tieConvention}
            </p>
          </div>
        </div>
      )}

      {/* Readiness KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Siswa Siap Diperingkatkan
            </span>
            <div className="grid size-9 place-items-center rounded-xl bg-blue-50 text-blue-600">
              <Trophy className="size-4.5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-extrabold text-slate-900">
            {rankings.rankedStudentCount}
            <span className="text-base font-medium text-slate-400">
              /{rankings.totalStudents}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Memiliki nilai akhir resmi lengkap di seluruh mapel
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Belum Lengkap / Belum Tersedia
            </span>
            <div className="grid size-9 place-items-center rounded-xl bg-amber-50 text-amber-600">
              <Clock className="size-4.5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-extrabold text-amber-700">
            {rankings.incompleteStudentCount}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Tidak diberi peringkat sementara agar perbandingan tetap adil
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Mata Pelajaran Rombel
            </span>
            <div className="grid size-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
              <BookOpen className="size-4.5" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-extrabold text-slate-900">
            {rankings.totalSubjects}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Semua mapel pada periode terpilih wajib memiliki nilai akhir resmi
          </p>
        </div>
      </div>

      {/* Ranking & Readiness Table */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70 backdrop-blur-[1px]">
            <Loader2 className="size-6 animate-spin text-blue-600" />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Daftar Peringkat &amp; Kesiapan Nilai Siswa
            </h2>
            <p className="text-xs text-slate-500">
              Rata-rata penilaian harian hanya ditampilkan sebagai referensi
              kelengkapan, bukan dasar peringkat resmi.
            </p>
          </div>
        </div>

        {rankings.entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <Users className="mb-2.5 size-9 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              Belum ada siswa terdaftar di rombel ini
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3.5 text-center">Peringkat</th>
                  <th className="px-4 py-3.5">Siswa</th>
                  <th className="px-4 py-3.5 text-center">
                    Rata-Rata Nilai Akhir Resmi
                  </th>
                  <th className="px-4 py-3.5 text-center">
                    Kelengkapan Nilai Akhir
                  </th>
                  <th className="px-4 py-3.5 text-center">
                    Referensi Penilaian Harian
                  </th>
                  <th className="px-5 py-3.5 text-right">Status Kesiapan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rankings.entries.map((entry) => (
                  <tr
                    key={entry.studentId}
                    className="transition hover:bg-blue-50/25"
                  >
                    <td className="px-5 py-3.5 text-center">
                      {entry.rank !== null ? (
                        <div className="inline-flex items-center gap-1 rounded-xl bg-blue-50 px-2.5 py-1 text-xs font-extrabold text-blue-700">
                          #{entry.rank}
                          {entry.isTied && (
                            <span className="rounded bg-blue-200/70 px-1 text-[10px] font-semibold">
                              Seri
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs font-medium text-slate-400">
                          —
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {entry.studentName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        NIS: {entry.nis || "—"} • NISN: {entry.nisn || "—"}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-center">
                      {entry.officialFinalAverage !== null ? (
                        <span
                          className={`inline-flex min-w-[3.5rem] justify-center rounded-lg border px-2.5 py-1 text-xs font-bold ${getScoreToneClass(
                            entry.officialFinalAverage
                          )}`}
                        >
                          {formatScoreValue(entry.officialFinalAverage)}
                        </span>
                      ) : (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                          Belum Tersedia
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-center text-xs text-slate-600">
                      <span className="font-semibold text-slate-800">
                        {entry.officialSubjectsCompleted}
                      </span>
                      /{entry.totalSubjects} mapel
                    </td>

                    <td className="px-4 py-3.5 text-center text-xs text-slate-600">
                      {entry.assessmentAverageReference !== null ? (
                        <div>
                          <span className="font-semibold text-slate-800">
                            {formatScoreValue(entry.assessmentAverageReference)}
                          </span>
                          <span className="ml-1 text-[11px] text-slate-400">
                            ({entry.gradedAssessmentSubjects}/
                            {entry.totalSubjects} mapel)
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400">Belum Ada Nilai</span>
                      )}
                    </td>

                    <td className="px-5 py-3.5 text-right">
                      {entry.readinessStatus === "ready" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="size-3" />
                          Siap
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                          <Info className="size-3" />
                          {entry.readinessStatus === "incomplete"
                            ? "Nilai Belum Lengkap"
                            : "Menunggu Nilai Akhir"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
