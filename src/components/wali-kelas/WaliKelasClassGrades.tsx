"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Award,
  BookOpen,
  ChevronRight,
  Filter,
  Inbox,
  Info,
  Printer,
  RefreshCw,
  Search,
  TrendingUp,
} from "lucide-react";
import type { WaliKelasClassGradesPayload } from "@/lib/wali-kelas-academic";
import {
  PeriodFilterBar,
  formatScoreValue,
} from "@/components/wali-kelas/PeriodFilterBar";
import { Skeleton } from "@/components/ui/Loaders";

function getInitials(name: string): string {
  if (!name) return "S";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function getGradePredicate(avg: number | null): { label: string; badge: string } {
  if (avg === null) {
    return {
      label: "-",
      badge: "bg-slate-100 text-slate-500 border-slate-200",
    };
  }
  if (avg >= 85) {
    return {
      label: "A",
      badge: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
    };
  }
  if (avg >= 75) {
    return {
      label: "B",
      badge: "bg-blue-50 text-blue-700 border-blue-200/70",
    };
  }
  if (avg >= 60) {
    return {
      label: "C",
      badge: "bg-amber-50 text-amber-700 border-amber-200/70",
    };
  }
  return {
    label: "D",
    badge: "bg-rose-50 text-rose-700 border-rose-200/70",
  };
}

export function WaliKelasClassGrades({
  initialData,
}: {
  initialData: WaliKelasClassGradesPayload;
}) {
  const [data, setData] = useState<WaliKelasClassGradesPayload>(initialData);
  const [academicYear, setAcademicYear] = useState(
    initialData.appliedFilters.academicYear
  );
  const [semester, setSemester] = useState(initialData.appliedFilters.semester);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    initialData.appliedFilters.subjectId || ""
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestCounter = useRef(0);

  async function fetchClassGrades(
    nextYear: string,
    nextSemester: string,
    nextSubjectId?: string
  ) {
    const currentReq = ++requestCounter.current;
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (nextYear) params.set("academicYear", nextYear);
      if (nextSemester) params.set("semester", nextSemester);
      if (nextSubjectId) params.set("subjectId", nextSubjectId);

      const res = await fetch(
        `/api/wali-kelas/class-grades?${params.toString()}`,
        { cache: "no-store" }
      );
      const json = await res.json();

      if (currentReq !== requestCounter.current) return;

      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal memuat nilai kelas");
      }

      setData(json.data);
      setSelectedSubjectId(json.data.appliedFilters.subjectId || "");
    } catch (err: unknown) {
      if (currentReq === requestCounter.current) {
        setError(
          err instanceof Error ? err.message : "Gagal memuat nilai kelas"
        );
      }
    } finally {
      if (currentReq === requestCounter.current) {
        setLoading(false);
      }
    }
  }

  const filteredStudents = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return data.students;
    return data.students.filter(
      (st) =>
        st.studentName.toLowerCase().includes(q) ||
        (st.nis || "").toLowerCase().includes(q) ||
        (st.nisn || "").toLowerCase().includes(q)
    );
  }, [data.students, searchQuery]);

  const distTotal = useMemo(() => {
    const { A, B, C, D } = data.summary.distribution;
    return A + B + C + D;
  }, [data.summary.distribution]);

  const selectedSubject = data.selectedSubject;

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      {/* 1. Header Section */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <span>Portal Wali Kelas</span>
            <ChevronRight className="size-3 text-slate-400" />
            <span className="font-bold text-blue-600">Nilai Kelas</span>
          </div>
          <h1 className="mt-1 font-sans text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
            Nilai Kelas
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            Tinjauan nilai siswa rombel{" "}
            <span className="font-semibold text-slate-700">
              {data.homeroomClass.name}
            </span>{" "}
            berdasarkan mata pelajaran (hanya-baca).
          </p>
        </div>

        {/* Top Controls: Subject Selector (replaces Admin/Kurikulum rombel selector), Print, Refresh */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <BookOpen className="size-4 text-blue-600" />
            <select
              value={selectedSubjectId}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedSubjectId(val);
                void fetchClassGrades(academicYear, semester, val);
              }}
              disabled={loading || data.subjectsList.length === 0}
              aria-label="Pilih Mata Pelajaran"
              className="h-9.5 max-w-[260px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 shadow-2xs outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:opacity-50"
            >
              {data.subjectsList.length > 0 ? (
                data.subjectsList.map((subj) => (
                  <option key={subj.subjectId} value={subj.subjectId}>
                    {subj.subjectName}
                    {subj.subjectCode ? ` (${subj.subjectCode})` : ""}
                  </option>
                ))
              ) : (
                <option value="">Belum ada mata pelajaran</option>
              )}
            </select>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            aria-label="Cetak nilai kelas"
            className="inline-flex h-9.5 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
          >
            <Printer className="size-3.5 text-slate-500" />
            <span className="hidden sm:inline">Cetak</span>
          </button>

          <button
            type="button"
            onClick={() =>
              void fetchClassGrades(
                academicYear,
                semester,
                selectedSubjectId || undefined
              )
            }
            disabled={loading}
            aria-label="Segarkan data nilai kelas"
            className="grid size-9.5 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
          >
            <RefreshCw
              className={`size-3.5 ${
                loading ? "animate-spin text-blue-600" : "text-slate-500"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Period & Rombel Context Bar (No Rombel Selector) */}
      <PeriodFilterBar
        rombelName={data.homeroomClass.name}
        grade={data.homeroomClass.grade}
        academicYear={academicYear}
        semester={semester}
        availableAcademicYears={data.availableAcademicYears}
        availableSemesters={data.availableSemesters}
        onAcademicYearChange={(val) => {
          setAcademicYear(val);
          setSelectedSubjectId("");
          void fetchClassGrades(val, semester);
        }}
        onSemesterChange={(val) => {
          setSemester(val);
          setSelectedSubjectId("");
          void fetchClassGrades(academicYear, val);
        }}
      />

      {/* Selected Subject Info Notice */}
      {selectedSubject && (
        <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-xs text-blue-900">
          <Info className="mt-0.5 size-4 shrink-0 text-blue-600" />
          <div className="space-y-0.5 leading-relaxed">
            <p className="font-semibold">
              Mata Pelajaran: {selectedSubject.subjectName}
              {selectedSubject.subjectCode
                ? ` (${selectedSubject.subjectCode})`
                : ""}{" "}
              • Pengampu: {selectedSubject.teacherName}
            </p>
            <p className="text-blue-800/90">
              {data.gradingPolicy.sourceDescription}{" "}
              {data.gradingPolicy.calculationNote}
            </p>
          </div>
        </div>
      )}

      {/* 2. Error State */}
      {error && !loading && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-rose-600" />
          <div className="flex-1">
            <h2 className="font-semibold text-rose-900">
              Data nilai kelas tidak dapat dimuat
            </h2>
            <p className="mt-0.5 text-xs text-rose-700">{error}</p>
          </div>
          <button
            type="button"
            onClick={() =>
              void fetchClassGrades(
                academicYear,
                semester,
                selectedSubjectId || undefined
              )
            }
            className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* 3. Class Summary Widgets (Matching Admin/Kurikulum Nilai Kelas layout) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Card 1: Rata-Rata Kelas */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Rata-Rata Kelas
            </span>
            <div className="grid size-9 place-items-center rounded-xl bg-blue-50 text-blue-600">
              <Award className="size-5" />
            </div>
          </div>
          <div className="mt-3">
            {loading ? (
              <div className="h-10 w-24 animate-pulse rounded-lg bg-slate-200" />
            ) : data.summary.average !== null ? (
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-extrabold tracking-tight text-slate-900">
                  {formatScoreValue(data.summary.average)}
                </span>
                <span className="text-xs font-bold text-slate-400">/ 100</span>
              </div>
            ) : (
              <div className="text-sm font-semibold italic text-slate-400">
                Belum ada data nilai
              </div>
            )}
            <p className="mt-1 text-xs font-medium text-slate-500">
              Rata-rata penilaian tugas &amp; kuis pada mapel terpilih
            </p>
          </div>
        </div>

        {/* Card 2: Progress Akademik LMS */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Progress Akademik LMS
            </span>
            <div className="grid size-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
              <TrendingUp className="size-5" />
            </div>
          </div>
          <div className="mt-3">
            {loading ? (
              <div className="space-y-2">
                <div className="h-8 w-20 animate-pulse rounded-lg bg-slate-200" />
                <div className="h-2.5 w-full animate-pulse rounded-full bg-slate-200" />
              </div>
            ) : (
              <>
                <div className="flex items-baseline justify-between">
                  <span className="text-3xl font-extrabold text-slate-900">
                    {data.summary.academicProgress}%
                  </span>
                  <span className="text-xs font-semibold text-emerald-600">
                    Selesai Dikerjakan
                  </span>
                </div>
                <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-500"
                    style={{ width: `${data.summary.academicProgress}%` }}
                  />
                </div>
              </>
            )}
            <p className="mt-2 text-xs font-medium text-slate-500">
              Penyelesaian pengumpulan tugas &amp; kuis mapel ini
            </p>
          </div>
        </div>

        {/* Card 3: Distribusi Nilai Siswa */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Distribusi Nilai
            </span>
            <span className="text-xs font-semibold text-slate-500">
              {data.classInfo.totalStudents} Siswa
            </span>
          </div>

          <div className="mt-3">
            {loading ? (
              <div className="h-10 w-full animate-pulse rounded-lg bg-slate-200" />
            ) : (
              <>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-2">
                    <span className="text-[10px] font-bold text-emerald-700">
                      A (&ge;85)
                    </span>
                    <p className="mt-0.5 text-base font-extrabold text-emerald-800">
                      {data.summary.distribution.A}
                    </p>
                  </div>
                  <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-2">
                    <span className="text-[10px] font-bold text-blue-700">
                      B (75-84)
                    </span>
                    <p className="mt-0.5 text-base font-extrabold text-blue-800">
                      {data.summary.distribution.B}
                    </p>
                  </div>
                  <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-2">
                    <span className="text-[10px] font-bold text-amber-700">
                      C (60-74)
                    </span>
                    <p className="mt-0.5 text-base font-extrabold text-amber-800">
                      {data.summary.distribution.C}
                    </p>
                  </div>
                  <div className="rounded-xl border border-rose-100 bg-rose-50/60 p-2">
                    <span className="text-[10px] font-bold text-rose-700">
                      D (&lt;60)
                    </span>
                    <p className="mt-0.5 text-base font-extrabold text-rose-800">
                      {data.summary.distribution.D}
                    </p>
                  </div>
                </div>

                {distTotal > 0 && (
                  <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="bg-emerald-500"
                      style={{
                        width: `${(data.summary.distribution.A / distTotal) * 100}%`,
                      }}
                      title={`A: ${data.summary.distribution.A}`}
                    />
                    <div
                      className="bg-blue-500"
                      style={{
                        width: `${(data.summary.distribution.B / distTotal) * 100}%`,
                      }}
                      title={`B: ${data.summary.distribution.B}`}
                    />
                    <div
                      className="bg-amber-500"
                      style={{
                        width: `${(data.summary.distribution.C / distTotal) * 100}%`,
                      }}
                      title={`C: ${data.summary.distribution.C}`}
                    />
                    <div
                      className="bg-rose-500"
                      style={{
                        width: `${(data.summary.distribution.D / distTotal) * 100}%`,
                      }}
                      title={`D: ${data.summary.distribution.D}`}
                    />
                  </div>
                )}

                <p className="mt-2 text-[11px] text-slate-400">
                  {data.summary.distribution.incomplete} siswa belum memiliki
                  nilai pada mapel ini
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 4. Student Grade Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {/* Table Header Controls */}
        <div className="flex flex-col gap-3.5 border-b border-slate-200/90 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Daftar Nilai Siswa
            </h2>
            <span className="rounded-full border border-blue-200/60 bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700">
              {data.classInfo.name}
            </span>
            {selectedSubject && (
              <span className="rounded-full border border-indigo-200/60 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                {selectedSubject.subjectName}
              </span>
            )}
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
              {filteredStudents.length} Siswa
            </span>
          </div>

          <div className="relative min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari siswa, NIS, atau NISN..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-8.5 pr-3 text-xs text-slate-800 placeholder-slate-400 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
            />
          </div>
        </div>

        {/* Table Data */}
        <div
          role="region"
          aria-label={`Daftar nilai siswa rombel ${data.homeroomClass.name}`}
          tabIndex={0}
          className="overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30"
        >
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200/90 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th scope="col" className="w-12 px-4 py-3.5 text-center sm:px-6">
                  No
                </th>
                <th scope="col" className="px-4 py-3.5 sm:px-6">
                  Nama Siswa
                </th>
                <th scope="col" className="px-4 py-3.5 text-center sm:px-6">
                  Rata-Rata Tugas
                </th>
                <th scope="col" className="px-4 py-3.5 text-center sm:px-6">
                  Rata-Rata Kuis
                </th>
                <th scope="col" className="px-4 py-3.5 text-center sm:px-6">
                  Rata-Rata Penilaian
                </th>
                <th scope="col" className="px-4 py-3.5 text-center sm:px-6">
                  Progress LMS
                </th>
                <th scope="col" className="px-4 py-3.5 text-center sm:px-6">
                  Predikat
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-4 py-3.5 text-center font-semibold text-slate-400 sm:px-6">
                      {i + 1}
                    </td>
                    <td className="px-4 py-3.5 sm:px-6">
                      <div className="flex items-center gap-3">
                        <Skeleton className="size-8 rounded-full" />
                        <div className="space-y-1.5">
                          <Skeleton className="h-4 w-32" />
                          <Skeleton className="h-3 w-20" />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-center sm:px-6">
                      <Skeleton className="mx-auto h-4 w-12" />
                    </td>
                    <td className="px-4 py-3.5 text-center sm:px-6">
                      <Skeleton className="mx-auto h-4 w-12" />
                    </td>
                    <td className="px-4 py-3.5 text-center sm:px-6">
                      <Skeleton className="mx-auto h-6 w-14 rounded-lg" />
                    </td>
                    <td className="px-4 py-3.5 text-center sm:px-6">
                      <Skeleton className="mx-auto h-4 w-16" />
                    </td>
                    <td className="px-4 py-3.5 text-center sm:px-6">
                      <Skeleton className="mx-auto h-5 w-8 rounded-md" />
                    </td>
                  </tr>
                ))
              ) : data.subjectsList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-16 text-center">
                    <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
                      <BookOpen className="size-6" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-800">
                      Belum ada mata pelajaran untuk periode ini
                    </h3>
                    <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
                      Pastikan Kurikulum telah menugaskan mata pelajaran ke rombel{" "}
                      {data.homeroomClass.name} atau pilih periode Tahun Ajaran
                      lainnya.
                    </p>
                  </td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-16 text-center">
                    <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
                      <Inbox className="size-6" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-800">
                      {searchQuery
                        ? "Tidak ada siswa yang sesuai pencarian"
                        : "Belum ada siswa di rombel ini"}
                    </h3>
                    <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
                      {searchQuery
                        ? "Coba sesuaikan kata kunci nama siswa, NIS, atau NISN yang dicari."
                        : "Data nilai siswa akan otomatis tampil di sini saat aktivitas pembelajaran berjalan."}
                    </p>
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
                      >
                        <Filter className="size-3 text-slate-400" />
                        Reset Pencarian
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredStudents.map((st, idx) => {
                  const pred = getGradePredicate(st.average);
                  return (
                    <tr
                      key={st.studentId}
                      className="transition-colors duration-150 hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3.5 text-center font-semibold text-slate-400 sm:px-6">
                        {idx + 1}
                      </td>

                      <td className="px-4 py-3.5 sm:px-6">
                        <div className="flex items-center gap-3">
                          <div className="grid size-8 shrink-0 place-items-center rounded-full border border-slate-200 bg-slate-100 text-xs font-bold text-slate-700">
                            {getInitials(st.studentName)}
                          </div>
                          <div>
                            <p className="font-bold leading-tight text-slate-900">
                              {st.studentName}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                              {st.nis
                                ? `NIS. ${st.nis}`
                                : st.nisn
                                  ? `NISN. ${st.nisn}`
                                  : "NIS Belum terdata"}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-center sm:px-6">
                        {st.assignmentAverage !== null ? (
                          <div>
                            <span className="text-xs font-bold text-slate-800">
                              {formatScoreValue(st.assignmentAverage)}
                            </span>
                            <div className="text-[10px] text-slate-400">
                              {st.gradedAssignmentCount}/
                              {st.totalAssignmentCount} tugas
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] italic text-slate-400">
                            Belum ada nilai
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-center sm:px-6">
                        {st.quizAverage !== null ? (
                          <div>
                            <span className="text-xs font-bold text-slate-800">
                              {formatScoreValue(st.quizAverage)}
                            </span>
                            <div className="text-[10px] text-slate-400">
                              {st.gradedQuizCount}/{st.totalQuizCount} kuis
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] italic text-slate-400">
                            Belum ada nilai
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-center sm:px-6">
                        {st.average !== null ? (
                          <span className="inline-block rounded-lg border border-blue-200/60 bg-blue-50 px-2.5 py-1 text-xs font-extrabold text-blue-700">
                            {formatScoreValue(st.average)}
                          </span>
                        ) : (
                          <span className="text-[11px] italic text-slate-400">
                            Belum ada nilai
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-center sm:px-6">
                        <div className="inline-flex items-center gap-2">
                          <div className="h-2 w-16 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-blue-600"
                              style={{ width: `${st.academicProgress}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-semibold text-slate-700">
                            {st.academicProgress}%
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-center sm:px-6">
                        <span
                          className={`inline-flex items-center justify-center rounded-md border px-2 py-0.5 text-xs font-bold ${pred.badge}`}
                        >
                          {pred.label}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
