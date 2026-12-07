"use client";

import { useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  HelpCircle,
  Info,
  Loader2,
  User,
} from "lucide-react";
import type {
  WaliKelasAcademicDataset,
  StudentAcademicRecord,
  SubjectSummaryRecord,
} from "@/lib/wali-kelas-academic";
import {
  PeriodFilterBar,
  formatScoreValue,
  getScoreToneClass,
} from "@/components/wali-kelas/PeriodFilterBar";

type GradesPayload = {
  homeroomClass: WaliKelasAcademicDataset["homeroomClass"];
  appliedFilters: WaliKelasAcademicDataset["appliedFilters"];
  availableAcademicYears: string[];
  availableSemesters: Array<"Ganjil" | "Genap">;
  subjects: SubjectSummaryRecord[];
  studentOptions: Array<{
    studentId: string;
    name: string;
    nis: string | null;
  }>;
  students: StudentAcademicRecord[];
  gradingPolicy: WaliKelasAcademicDataset["gradingPolicy"];
};

export function WaliKelasGrades({
  initialData,
}: {
  initialData: GradesPayload;
}) {
  const [data, setData] = useState<GradesPayload>(initialData);
  const [academicYear, setAcademicYear] = useState(
    initialData.appliedFilters.academicYear
  );
  const [semester, setSemester] = useState(initialData.appliedFilters.semester);
  const [subjectId, setSubjectId] = useState(
    initialData.appliedFilters.subjectId || "all"
  );
  const [studentId, setStudentId] = useState(
    initialData.appliedFilters.studentId || "all"
  );
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fetchGrades(
    nextYear: string,
    nextSemester: string,
    nextSubjectId: string,
    nextStudentId: string
  ) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (nextYear) params.set("academicYear", nextYear);
      if (nextSemester) params.set("semester", nextSemester);
      if (nextSubjectId && nextSubjectId !== "all") {
        params.set("subjectId", nextSubjectId);
      }
      if (nextStudentId && nextStudentId !== "all") {
        params.set("studentId", nextStudentId);
      }

      const res = await fetch(`/api/wali-kelas/grades?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal memuat nilai akademik");
      }
      setData(json.data);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat nilai akademik"
      );
    } finally {
      setLoading(false);
    }
  }

  function toggleRow(key: string) {
    setExpandedRows((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  // Flatten (student, subject) rows for centralized table display
  const gradeRows = data.students.flatMap((st) =>
    st.subjects.map((subj) => ({
      rowKey: `${st.studentId}:${subj.subjectId}`,
      student: st,
      subject: subj,
    }))
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Nilai Akademik
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Pemantauan nilai seluruh mata pelajaran di rombel{" "}
          <span className="font-semibold text-slate-700">
            {data.homeroomClass.name}
          </span>{" "}
          secara terpusat dan hanya-baca.
        </p>
      </div>

      {/* Filters: Academic Year, Semester, Subject, Student */}
      <PeriodFilterBar
        rombelName={data.homeroomClass.name}
        grade={data.homeroomClass.grade}
        academicYear={academicYear}
        semester={semester}
        availableAcademicYears={data.availableAcademicYears}
        availableSemesters={data.availableSemesters}
        onAcademicYearChange={(val) => {
          setAcademicYear(val);
          setSubjectId("all");
          void fetchGrades(val, semester, "all", studentId);
        }}
        onSemesterChange={(val) => {
          setSemester(val);
          setSubjectId("all");
          void fetchGrades(academicYear, val, "all", studentId);
        }}
        extraControls={
          <>
            <div className="flex items-center gap-1.5">
              <BookOpen className="size-3.5 text-slate-400" />
              <select
                aria-label="Filter Mata Pelajaran"
                value={subjectId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSubjectId(val);
                  void fetchGrades(academicYear, semester, val, studentId);
                }}
                className="max-w-[200px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="all">
                  Semua Mapel ({data.subjects.length})
                </option>
                {data.subjects.map((subj) => (
                  <option key={subj.subjectId} value={subj.subjectId}>
                    {subj.subjectName}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <User className="size-3.5 text-slate-400" />
              <select
                aria-label="Filter Siswa"
                value={studentId}
                onChange={(e) => {
                  const val = e.target.value;
                  setStudentId(val);
                  void fetchGrades(academicYear, semester, subjectId, val);
                }}
                className="max-w-[200px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="all">
                  Semua Siswa ({data.studentOptions.length})
                </option>
                {data.studentOptions.map((st) => (
                  <option key={st.studentId} value={st.studentId}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          </>
        }
      />

      {/* Policy / Read-Only Notice */}
      <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-xs text-blue-900">
        <Info className="mt-0.5 size-4 shrink-0 text-blue-600" />
        <div className="space-y-0.5 leading-relaxed">
          <p className="font-semibold">
            Sumber Data Nilai &amp; Status Read-Only
          </p>
          <p className="text-blue-800/90">
            {data.gradingPolicy.sourceDescription}{" "}
            {data.gradingPolicy.calculationNote} Wali Kelas hanya dapat
            memantau nilai tanpa mengubah skor, status penilaian, atau umpan
            balik guru mata pelajaran.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Student Overall Averages Strip */}
      {data.students.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.students.map((st) => (
            <div
              key={st.studentId}
              className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs"
            >
              <div className="min-w-0 pr-3">
                <div className="truncate text-sm font-semibold text-slate-900">
                  {st.name}
                </div>
                <div className="text-[11px] text-slate-500">
                  {st.gradedSubjectCount}/{st.totalSubjectCount} mapel ternilai
                  • Tugas {formatScoreValue(st.assignmentAverage)} • Kuis{" "}
                  {formatScoreValue(st.quizAverage)}
                </div>
              </div>
              <span
                className={`shrink-0 rounded-xl border px-2.5 py-1 text-xs font-bold ${getScoreToneClass(
                  st.overallAverage
                )}`}
              >
                {st.overallAverage !== null
                  ? formatScoreValue(st.overallAverage)
                  : "Belum"}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Main Centralized Grades Table */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70 backdrop-blur-[1px]">
            <Loader2 className="size-6 animate-spin text-blue-600" />
          </div>
        )}

        {gradeRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <BookOpen className="mb-2.5 size-9 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">
              Belum ada data nilai untuk filter yang dipilih
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              Pastikan Tahun Ajaran, Semester, Mata Pelajaran, dan Siswa yang
              dipilih sesuai dengan periode pembelajaran rombel ini.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3.5">Siswa</th>
                  <th className="px-4 py-3.5">Mata Pelajaran</th>
                  <th className="px-3 py-3.5 text-center">Nilai Tugas</th>
                  <th className="px-3 py-3.5 text-center">Nilai Kuis</th>
                  <th className="px-3 py-3.5 text-center">Rata-Rata Penilaian</th>
                  <th className="px-3 py-3.5 text-center">Nilai Akhir Resmi</th>
                  <th className="px-5 py-3.5 text-right">Rincian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gradeRows.map(({ rowKey, student, subject }) => {
                  const isExpanded = Boolean(expandedRows[rowKey]);
                  const hasDetails =
                    subject.assignments.length + subject.quizzes.length > 0;

                  return (
                    <tr
                      key={rowKey}
                      className="group transition hover:bg-blue-50/25"
                    >
                      <td className="px-5 py-3.5 align-top">
                        <div className="font-semibold text-slate-900">
                          {student.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          NIS: {student.nis || "—"}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="font-semibold text-slate-800">
                          {subject.subjectName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {subject.teacherName}
                        </div>

                        {isExpanded && hasDetails && (
                          <div className="mt-3 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs">
                            {[...subject.assignments, ...subject.quizzes].map(
                              (item) => (
                                <div
                                  key={`${item.kind}-${item.id}`}
                                  className="flex items-center justify-between gap-3"
                                >
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    {item.kind === "kuis" ? (
                                      <HelpCircle className="size-3.5 shrink-0 text-indigo-500" />
                                    ) : (
                                      <ClipboardList className="size-3.5 shrink-0 text-blue-500" />
                                    )}
                                    <span className="truncate text-slate-700">
                                      {item.title}
                                    </span>
                                  </div>
                                  <span className="shrink-0 font-semibold text-slate-900">
                                    {item.score !== null
                                      ? formatScoreValue(item.score)
                                      : item.status === "pending_manual"
                                        ? "Menunggu Koreksi"
                                        : item.status === "submitted"
                                          ? "Dikumpulkan"
                                          : "Belum Ada Nilai"}
                                  </span>
                                </div>
                              )
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-3.5 text-center align-top text-xs">
                        <div className="font-semibold text-slate-800">
                          {subject.assignmentAverage !== null
                            ? formatScoreValue(subject.assignmentAverage)
                            : "Belum Ada"}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {subject.gradedAssignmentCount}/
                          {subject.totalAssignmentCount} tugas
                        </div>
                      </td>

                      <td className="px-3 py-3.5 text-center align-top text-xs">
                        <div className="font-semibold text-slate-800">
                          {subject.quizAverage !== null
                            ? formatScoreValue(subject.quizAverage)
                            : "Belum Ada"}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {subject.gradedQuizCount}/{subject.totalQuizCount}{" "}
                          kuis
                        </div>
                      </td>

                      <td className="px-3 py-3.5 text-center align-top">
                        <span
                          className={`inline-flex min-w-[3.5rem] justify-center rounded-lg border px-2 py-0.5 text-xs font-bold ${getScoreToneClass(
                            subject.assessmentAverage
                          )}`}
                        >
                          {subject.assessmentAverage !== null
                            ? formatScoreValue(subject.assessmentAverage)
                            : "Belum"}
                        </span>
                      </td>

                      <td className="px-3 py-3.5 text-center align-top text-xs">
                        {subject.officialFinalGrade !== null ? (
                          <span className="font-bold text-slate-900">
                            {formatScoreValue(subject.officialFinalGrade)}
                          </span>
                        ) : (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                            Belum Tersedia
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-3.5 text-right align-top">
                        {hasDetails ? (
                          <button
                            type="button"
                            onClick={() => toggleRow(rowKey)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                          >
                            {isExpanded ? (
                              <>
                                Tutup
                                <ChevronUp className="size-3.5" />
                              </>
                            ) : (
                              <>
                                {subject.assignments.length +
                                  subject.quizzes.length}{" "}
                                item
                                <ChevronDown className="size-3.5" />
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">
                            0 item
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
