"use client";

import { useState, useMemo } from "react";
import {
  Search,
  Users,
  Eye,
  X,
  Mail,
  Phone,
  BookOpen,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  ClipboardList,
  HelpCircle,
  Download,
  MapPin,
  Calendar,
  Home,
} from "lucide-react";
import type {
  WaliKelasAcademicDataset,
  StudentAcademicRecord,
} from "@/lib/wali-kelas-academic";
import {
  PeriodFilterBar,
  formatScoreValue,
  getScoreToneClass,
} from "@/components/wali-kelas/PeriodFilterBar";

type StudentsPayload = {
  homeroomClass: WaliKelasAcademicDataset["homeroomClass"];
  appliedFilters: WaliKelasAcademicDataset["appliedFilters"];
  availableAcademicYears: string[];
  availableSemesters: Array<"Ganjil" | "Genap">;
  students: StudentAcademicRecord[];
  totalSubjects: number;
  gradingPolicy: WaliKelasAcademicDataset["gradingPolicy"];
};

function CompletenessBadge({
  status,
}: {
  status: StudentAcademicRecord["completenessStatus"];
}) {
  if (status === "lengkap") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
        <CheckCircle2 className="size-3" />
        Lengkap
      </span>
    );
  }
  if (status === "sebagian") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
        <Clock className="size-3" />
        Sebagian
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">
      <AlertCircle className="size-3" />
      Belum Ada Nilai
    </span>
  );
}

function formatBirthDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const year = d.getUTCFullYear();
  return `${day}/${month}/${year}`;
}

function AssessmentStatusPill({ status }: { status: string }) {
  if (status === "graded") {
    return (
      <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
        Dinilai
      </span>
    );
  }
  if (status === "pending_manual") {
    return (
      <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
        Menunggu Koreksi
      </span>
    );
  }
  if (status === "submitted") {
    return (
      <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
        Dikumpulkan
      </span>
    );
  }
  return (
    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
      Belum Ada Nilai
    </span>
  );
}

export function WaliKelasStudents({
  initialData,
}: {
  initialData: StudentsPayload;
}) {
  const [data, setData] = useState<StudentsPayload>(initialData);
  const [academicYear, setAcademicYear] = useState(
    initialData.appliedFilters.academicYear
  );
  const [semester, setSemester] = useState(initialData.appliedFilters.semester);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedStudent, setSelectedStudent] =
    useState<StudentAcademicRecord | null>(null);

  async function handleExportExcel() {
    setExporting(true);
    setError(null);
    try {
      const res = await fetch("/api/wali-kelas/students/export", {
        cache: "no-store",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.message || "Gagal mengekspor data siswa ke Excel");
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="([^"]+)"/);
      const safeName = data.homeroomClass.name
        .trim()
        .replace(/\s+/g, "_")
        .replace(/[^A-Za-z0-9_-]/g, "");
      const filename = match?.[1] || `Data_Siswa_${safeName || "Rombel"}.xlsx`;

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal mengekspor data siswa ke Excel"
      );
    } finally {
      setExporting(false);
    }
  }

  async function fetchStudents(nextYear: string, nextSemester: string) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (nextYear) params.set("academicYear", nextYear);
      if (nextSemester) params.set("semester", nextSemester);
      const res = await fetch(`/api/wali-kelas/students?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal memuat data siswa");
      }
      setData(json.data);
      setSelectedStudent((prev) => {
        if (!prev) return null;
        return (
          json.data.students.find(
            (s: StudentAcademicRecord) => s.studentId === prev.studentId
          ) || null
        );
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal memuat data siswa");
    } finally {
      setLoading(false);
    }
  }

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data.students;
    return data.students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.nis || "").toLowerCase().includes(q) ||
        (s.nisn || "").toLowerCase().includes(q) ||
        (s.birthPlace || "").toLowerCase().includes(q) ||
        (s.address || "").toLowerCase().includes(q) ||
        (s.email || "").toLowerCase().includes(q)
    );
  }, [data.students, search]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Data Siswa
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Direktori siswa rombel{" "}
            <span className="font-semibold text-slate-700">
              {data.homeroomClass.name}
            </span>{" "}
            beserta biodata, ringkasan, dan detail hasil akademik per mata pelajaran.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportExcel}
          disabled={exporting || loading || data.students.length === 0}
          aria-label={`Ekspor Excel data siswa rombel ${data.homeroomClass.name}`}
          className="inline-flex items-center justify-center gap-2 self-start rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
        >
          {exporting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Download className="size-4" />
          )}
          <span>{exporting ? "Menyiapkan Excel..." : "Ekspor Excel"}</span>
        </button>
      </div>

      {/* Period Filter */}
      <PeriodFilterBar
        rombelName={data.homeroomClass.name}
        grade={data.homeroomClass.grade}
        academicYear={academicYear}
        semester={semester}
        availableAcademicYears={data.availableAcademicYears}
        availableSemesters={data.availableSemesters}
        onAcademicYearChange={(val) => {
          setAcademicYear(val);
          void fetchStudents(val, semester);
        }}
        onSemesterChange={(val) => {
          setSemester(val);
          void fetchStudents(academicYear, val);
        }}
      />

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Search & Count */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, NIS, NISN, tempat lahir, atau alamat..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
        <div className="text-xs font-medium text-slate-500">
          Menampilkan{" "}
          <span className="font-semibold text-slate-800">
            {filteredStudents.length}
          </span>{" "}
          dari{" "}
          <span className="font-semibold text-slate-800">
            {data.students.length}
          </span>{" "}
          siswa rombel
        </div>
      </div>

      {/* Student Table */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70 backdrop-blur-[1px]">
            <Loader2 className="size-6 animate-spin text-blue-600" />
          </div>
        )}

        {filteredStudents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <Users className="mb-2.5 size-9 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              {data.students.length === 0
                ? "Belum ada siswa terdaftar di rombel ini"
                : "Tidak ada siswa yang sesuai pencarian"}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {data.students.length === 0
                ? "Hubungi Admin untuk mendaftarkan siswa ke rombel ini."
                : "Coba gunakan kata kunci nama, NIS, atau NISN lain."}
            </p>
          </div>
        ) : (
          <div
            role="region"
            aria-label={`Daftar siswa rombel ${data.homeroomClass.name}`}
            tabIndex={0}
            className="overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30"
          >
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th scope="col" className="px-5 py-3.5">Nama Lengkap</th>
                  <th scope="col" className="px-4 py-3.5">Jenis Kelamin</th>
                  <th scope="col" className="px-4 py-3.5">Tempat &amp; Tanggal Lahir</th>
                  <th scope="col" className="px-4 py-3.5">Alamat</th>
                  <th scope="col" className="px-4 py-3.5">NISN / NIS</th>
                  <th scope="col" className="px-4 py-3.5 text-center">Ringkasan Akademik</th>
                  <th scope="col" className="px-4 py-3.5 text-center">Status Nilai</th>
                  <th scope="col" className="px-5 py-3.5 text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((st) => (
                  <tr
                    key={st.studentId}
                    className="transition hover:bg-blue-50/30"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="grid size-9 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">
                          {st.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900">
                            {st.name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {st.gradedSubjectCount}/{st.totalSubjectCount} mapel •{" "}
                            {st.gradedAssessmentCount}/{st.totalAssessmentCount}{" "}
                            penilaian
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700 whitespace-nowrap">
                      {st.gender || <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                      <div className="font-medium text-slate-800">
                        {st.birthPlace || "—"}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {formatBirthDate(st.birthDate)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 max-w-[200px]">
                      <span className="line-clamp-2">
                        {st.address || (
                          <span className="text-slate-400">Belum diisi</span>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                      <div>
                        NISN:{" "}
                        <span className="font-mono font-medium text-slate-800">
                          {st.nisn || "—"}
                        </span>
                      </div>
                      <div className="text-slate-500">
                        NIS:{" "}
                        <span className="font-mono font-medium text-slate-700">
                          {st.nis || "—"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span
                        className={`inline-flex min-w-[3.5rem] justify-center rounded-lg border px-2.5 py-1 text-xs font-bold ${getScoreToneClass(
                          st.overallAverage
                        )}`}
                      >
                        {st.overallAverage !== null
                          ? formatScoreValue(st.overallAverage)
                          : "Belum Ada"}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <CompletenessBadge status={st.completenessStatus} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedStudent(st)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/60 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-600 hover:text-white whitespace-nowrap"
                      >
                        <Eye className="size-3.5" />
                        Detail Akademik
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Student Detail Modal (Read-Only) */}
      {selectedStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
          onClick={() => setSelectedStudent(null)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-slate-50/80 px-6 py-4">
              <div className="flex items-center gap-3.5">
                <div className="grid size-12 place-items-center rounded-2xl bg-blue-600 text-sm font-bold text-white">
                  {selectedStudent.name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {selectedStudent.name}
                  </h2>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>NIS: {selectedStudent.nis || "—"}</span>
                    <span>•</span>
                    <span>NISN: {selectedStudent.nisn || "—"}</span>
                    {selectedStudent.gender && (
                      <>
                        <span>•</span>
                        <span>{selectedStudent.gender}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup detail siswa"
                onClick={() => setSelectedStudent(null)}
                className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
              >
                <X className="size-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              {/* Contact & Summary */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Rata-Rata Keseluruhan
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-slate-900">
                    {selectedStudent.overallAverage !== null
                      ? formatScoreValue(selectedStudent.overallAverage)
                      : "Belum Ada"}
                  </div>
                  <div className="mt-1">
                    <CompletenessBadge
                      status={selectedStudent.completenessStatus}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Rata-Rata Tugas / Kuis
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-3 text-sm">
                    <span>
                      Tugas:{" "}
                      <strong className="text-slate-900">
                        {formatScoreValue(selectedStudent.assignmentAverage)}
                      </strong>
                    </span>
                    <span>
                      Kuis:{" "}
                      <strong className="text-slate-900">
                        {formatScoreValue(selectedStudent.quizAverage)}
                      </strong>
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {selectedStudent.gradedAssessmentCount} dari{" "}
                    {selectedStudent.totalAssessmentCount} penilaian selesai
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs text-slate-600">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Biodata &amp; Kontak
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 truncate">
                    <MapPin className="size-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">
                      {selectedStudent.birthPlace || "Tempat lahir —"}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 truncate">
                    <Calendar className="size-3.5 shrink-0 text-slate-400" />
                    <span>{formatBirthDate(selectedStudent.birthDate)}</span>
                  </div>
                  <div className="mt-1 flex items-start gap-1.5">
                    <Home className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
                    <span className="line-clamp-2">
                      {selectedStudent.address || "Alamat belum diisi"}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 truncate">
                    <Mail className="size-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">
                      {selectedStudent.email || "Email belum diisi"}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 truncate">
                    <Phone className="size-3.5 shrink-0 text-slate-400" />
                    <span>{selectedStudent.phone || "No. HP belum diisi"}</span>
                  </div>
                </div>
              </div>

              {/* Per-Subject Results */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  Hasil Akademik per Mata Pelajaran (
                  {selectedStudent.subjects.length} Mapel)
                </h3>

                {selectedStudent.subjects.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
                    <BookOpen className="mx-auto mb-2 size-7 text-slate-300" />
                    Belum ada mata pelajaran pada periode ini.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {selectedStudent.subjects.map((subj) => (
                      <div
                        key={subj.subjectId}
                        className="rounded-xl border border-slate-200 bg-white p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-slate-900">
                              {subj.subjectName}
                            </div>
                            <div className="text-xs text-slate-500">
                              Guru: {subj.teacherName}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-lg bg-slate-100 px-2 py-1 font-medium text-slate-700">
                              Tugas: {formatScoreValue(subj.assignmentAverage)}
                            </span>
                            <span className="rounded-lg bg-slate-100 px-2 py-1 font-medium text-slate-700">
                              Kuis: {formatScoreValue(subj.quizAverage)}
                            </span>
                            <span
                              className={`rounded-lg border px-2.5 py-1 font-bold ${getScoreToneClass(
                                subj.assessmentAverage
                              )}`}
                            >
                              {subj.assessmentAverage !== null
                                ? `Rata-rata ${formatScoreValue(
                                    subj.assessmentAverage
                                  )}`
                                : "Belum Ada Nilai"}
                            </span>
                          </div>
                        </div>

                        {/* Individual Assessments */}
                        {subj.assignments.length + subj.quizzes.length > 0 ? (
                          <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2">
                            {[...subj.assignments, ...subj.quizzes].map(
                              (item) => (
                                <div
                                  key={`${item.kind}-${item.id}`}
                                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                                >
                                  <div className="flex min-w-0 items-center gap-2">
                                    {item.kind === "kuis" ? (
                                      <HelpCircle className="size-3.5 shrink-0 text-indigo-500" />
                                    ) : (
                                      <ClipboardList className="size-3.5 shrink-0 text-blue-500" />
                                    )}
                                    <span className="truncate font-medium text-slate-700">
                                      {item.title}
                                    </span>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-2">
                                    <AssessmentStatusPill
                                      status={item.status}
                                    />
                                    <span className="min-w-[2.2rem] text-right font-bold text-slate-900">
                                      {item.score !== null
                                        ? formatScoreValue(item.score)
                                        : "—"}
                                    </span>
                                  </div>
                                </div>
                              )
                            )}
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-slate-400">
                            Belum ada tugas atau kuis yang dipublikasikan pada
                            mata pelajaran ini.
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-6 py-3 text-xs text-slate-500">
              <span>Tampilan hanya-baca (Wali Kelas)</span>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="rounded-xl bg-slate-900 px-4 py-1.5 font-semibold text-white transition hover:bg-slate-800"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
