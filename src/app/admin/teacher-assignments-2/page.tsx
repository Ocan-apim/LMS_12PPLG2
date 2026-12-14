"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  GitBranch,
  Layers,
  RotateCcw,
  Save,
  Settings2,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Button, Spinner } from "@/components/ui";
import type { ApplicableGrade, SubjectCategory } from "@/lib/subject-classification";
import type {
  RombelResolutionItem,
  TeacherRefSummary,
} from "@/lib/penugasan-mapel-2";

interface AcademicYearOption {
  _id: string;
  name: string;
  semester: string;
  isActive: boolean;
}

interface DepartmentOption {
  _id: string;
  name: string;
  code: string;
}

interface EligibleTeacherOption extends TeacherRefSummary {
  assignedSubjectIdsInYear: string[];
  assignedSubjectCountInYear: number;
  canTakeThisSubject: boolean;
}

interface SubjectAssignmentItem {
  _id: string;
  name: string;
  code: string;
  category: SubjectCategory;
  department: { _id: string; name: string; code: string } | null;
  applicableGrades: number[];
  applicableGradesLabel: string;
  eligibleTeachers: EligibleTeacherOption[];
  groupAssignmentId: string | null;
  defaultTeacher: TeacherRefSummary | null;
  rombels: RombelResolutionItem[];
  overrideCount: number;
  status:
    | "Belum Ditugaskan"
    | "Sudah Ditugaskan"
    | "Belum Ada Guru Pengampu"
    | "Perlu Perhatian";
  statusNote: string | null;
}

interface OverviewSummary {
  applicableSubjects: number;
  assignedWithDefault: number;
  unassignedSubjects: number;
  totalOverrides: number;
  noEligibleTeachers: number;
}

const GRADE_OPTIONS: Array<{ value: ApplicableGrade; label: string }> = [
  { value: 10, label: "Kelas X (10)" },
  { value: 11, label: "Kelas XI (11)" },
  { value: 12, label: "Kelas XII (12)" },
];

function formatTeacherLabel(t?: TeacherRefSummary | null): string {
  if (!t) return "—";
  const prefix = t.kodeGuru ? `[${t.kodeGuru}] ` : "";
  const suffix = t.degree ? `, ${t.degree}` : "";
  return `${prefix}${t.name}${suffix}`;
}

function gradeRoman(grade: ApplicableGrade): string {
  return grade === 10 ? "X" : grade === 11 ? "XI" : "XII";
}

export default function PenugasanMapel2Page() {
  const [academicYears, setAcademicYears] = useState<AcademicYearOption[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>("");
  const [selectedDeptId, setSelectedDeptId] = useState<string>("");
  const [selectedGrade, setSelectedGrade] = useState<ApplicableGrade>(10);

  const [rombels, setRombels] = useState<
    Array<{ _id: string; name: string; grade: string }>
  >([]);
  const [subjects, setSubjects] = useState<SubjectAssignmentItem[]>([]);
  const [summary, setSummary] = useState<OverviewSummary>({
    applicableSubjects: 0,
    assignedWithDefault: 0,
    unassignedSubjects: 0,
    totalOverrides: 0,
    noEligibleTeachers: 0,
  });

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Active configuration modal state
  const [activeSubjectId, setActiveSubjectId] = useState<string | null>(null);
  const [selectedDefaultTeacherId, setSelectedDefaultTeacherId] =
    useState<string>("");
  const [savingDefault, setSavingDefault] = useState(false);
  const [savingOverrideClassId, setSavingOverrideClassId] = useState<
    string | null
  >(null);
  const [confirmRemoveGroup, setConfirmRemoveGroup] = useState(false);
  const [removingGroup, setRemovingGroup] = useState(false);

  async function loadAssignments(params?: {
    yearId?: string;
    deptId?: string;
    grade?: ApplicableGrade;
  }) {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      const yId = params?.yearId ?? selectedYearId;
      const dId = params?.deptId ?? selectedDeptId;
      const gr = params?.grade ?? selectedGrade;
      if (yId) qs.set("academicYearId", yId);
      if (dId) qs.set("departmentId", dId);
      qs.set("grade", String(gr));

      const res = await fetch(`/api/admin/teacher-assignments-2?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal memuat data Penugasan Mapel 2");
      }

      const d = json.data;
      setAcademicYears(d.academicYears || []);
      setDepartments(d.departments || []);
      if (d.selectedAcademicYearId) setSelectedYearId(d.selectedAcademicYearId);
      if (d.selectedDepartmentId) setSelectedDeptId(d.selectedDepartmentId);
      if (d.selectedGrade) setSelectedGrade(d.selectedGrade);
      setRombels(d.rombels || []);
      setSubjects(d.subjects || []);
      if (d.summary) setSummary(d.summary);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal memuat data Penugasan Mapel 2"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAssignments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeSubject =
    subjects.find((s) => s._id === activeSubjectId) || null;
  const selectedDept =
    departments.find((d) => d._id === selectedDeptId) || null;

  function openSubjectConfig(sub: SubjectAssignmentItem) {
    setActiveSubjectId(sub._id);
    setSelectedDefaultTeacherId(sub.defaultTeacher?._id || "");
    setConfirmRemoveGroup(false);
    setErrorMsg(null);
  }

  async function handleSaveDefault() {
    if (!activeSubject || !selectedDefaultTeacherId) return;
    setSavingDefault(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/admin/teacher-assignments-2/default", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academicYearId: selectedYearId,
          departmentId: selectedDeptId,
          grade: selectedGrade,
          subjectId: activeSubject._id,
          teacherId: selectedDefaultTeacherId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal menyimpan guru default");
      }
      setNoticeMsg(json.message || "Guru default berhasil disimpan.");
      await loadAssignments({
        yearId: selectedYearId,
        deptId: selectedDeptId,
        grade: selectedGrade,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menyimpan guru default"
      );
    } finally {
      setSavingDefault(false);
    }
  }

  async function handleRemoveGroupAssignment() {
    if (!activeSubject || !activeSubject.groupAssignmentId) return;
    setRemovingGroup(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/admin/teacher-assignments-2/default", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupAssignmentId: activeSubject.groupAssignmentId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal menghapus penugasan kelompok");
      }
      setConfirmRemoveGroup(false);
      setSelectedDefaultTeacherId("");
      setNoticeMsg(json.message || "Penugasan kelompok berhasil dihapus.");
      await loadAssignments({
        yearId: selectedYearId,
        deptId: selectedDeptId,
        grade: selectedGrade,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal menghapus penugasan kelompok"
      );
    } finally {
      setRemovingGroup(false);
    }
  }

  async function handleSetOverride(classId: string, teacherId: string) {
    if (!activeSubject?.groupAssignmentId || !teacherId) return;
    setSavingOverrideClassId(classId);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/admin/teacher-assignments-2/override", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupAssignmentId: activeSubject.groupAssignmentId,
          classId,
          teacherId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal menyimpan override rombel");
      }
      setNoticeMsg(json.message || "Override rombel berhasil disimpan.");
      await loadAssignments({
        yearId: selectedYearId,
        deptId: selectedDeptId,
        grade: selectedGrade,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menyimpan override rombel"
      );
    } finally {
      setSavingOverrideClassId(null);
    }
  }

  async function handleRestoreDefault(classId: string) {
    if (!activeSubject?.groupAssignmentId) return;
    setSavingOverrideClassId(classId);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch("/api/admin/teacher-assignments-2/override", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupAssignmentId: activeSubject.groupAssignmentId,
          classId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal mengembalikan ke default");
      }
      setNoticeMsg(
        json.message || "Rombel dikembalikan mengikuti guru default."
      );
      await loadAssignments({
        yearId: selectedYearId,
        deptId: selectedDeptId,
        grade: selectedGrade,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal mengembalikan override rombel"
      );
    } finally {
      setSavingOverrideClassId(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-xs font-semibold text-slate-400">
            Admin / <span className="text-blue-600">Penugasan Mapel 2</span>
          </div>
          <h1 className="mt-0.5 text-2xl font-bold text-slate-900">
            Penugasan Mapel 2
          </h1>
          <p className="text-sm text-slate-500">
            Atur guru pengampu berdasarkan{" "}
            <strong>Jurusan → Tingkat → Mata Pelajaran → Guru Pengampu</strong>{" "}
            dengan pewarisan default dan override per rombel.
          </p>
        </div>
      </div>

      {/* Feedback banners */}
      {errorMsg && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-500 hover:text-rose-700"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {noticeMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            <span>{noticeMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeMsg(null)}
            className="text-emerald-600 hover:text-emerald-800"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* Steps 1–3: Academic Year, Jurusan, Tingkat */}
      <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs md:grid-cols-3">
        <div>
          <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
            1. Tahun Ajaran
          </label>
          <select
            value={selectedYearId}
            onChange={(e) => {
              const nextYearId = e.target.value;
              setSelectedYearId(nextYearId);
              setActiveSubjectId(null);
              void loadAssignments({
                yearId: nextYearId,
                deptId: selectedDeptId,
                grade: selectedGrade,
              });
            }}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:outline-hidden"
          >
            {academicYears.map((y) => (
              <option key={y._id} value={y._id}>
                {y.name} — {y.semester} {y.isActive ? "(Aktif)" : ""}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
            2. Jurusan
          </label>
          <select
            value={selectedDeptId}
            onChange={(e) => {
              const nextDeptId = e.target.value;
              setSelectedDeptId(nextDeptId);
              setActiveSubjectId(null);
              void loadAssignments({
                yearId: selectedYearId,
                deptId: nextDeptId,
                grade: selectedGrade,
              });
            }}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:outline-hidden"
          >
            {departments.map((d) => (
              <option key={d._id} value={d._id}>
                {d.code} — {d.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
            3. Tingkat
          </label>
          <div className="grid grid-cols-3 gap-2">
            {GRADE_OPTIONS.map((g) => (
              <button
                key={g.value}
                type="button"
                onClick={() => {
                  setSelectedGrade(g.value);
                  setActiveSubjectId(null);
                  void loadAssignments({
                    yearId: selectedYearId,
                    deptId: selectedDeptId,
                    grade: g.value,
                  });
                }}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  selectedGrade === g.value
                    ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {gradeRoman(g.value)} ({g.value})
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Overview Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex size-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <BookOpen className="size-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Mapel Berlaku
            </div>
            <div className="text-2xl font-bold text-slate-900">
              {summary.applicableSubjects}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex size-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="size-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Sudah Ditugaskan
            </div>
            <div className="text-2xl font-bold text-emerald-700">
              {summary.assignedWithDefault}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex size-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Layers className="size-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Belum Ditugaskan
            </div>
            <div className="text-2xl font-bold text-amber-700">
              {summary.unassignedSubjects}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex size-11 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
            <GitBranch className="size-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Override Rombel
            </div>
            <div className="text-2xl font-bold text-purple-700">
              {summary.totalOverrides}
            </div>
          </div>
        </div>
      </div>

      {/* Step 4: Applicable Subjects List */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              4. Daftar Mata Pelajaran —{" "}
              {selectedDept
                ? `${gradeRoman(selectedGrade)} ${selectedDept.code}`
                : "Pilih Jurusan & Tingkat"}
            </h2>
            <p className="text-xs text-slate-500">
              Menampilkan mapel <strong>Umum</strong> dan{" "}
              <strong>Khusus Jurusan</strong> yang berlaku pada tingkat ini (
              {rombels.length} rombel terdaftar).
            </p>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-14 text-sm text-slate-400">
            <Spinner size="md" />
            <span className="ml-2">Memuat daftar mata pelajaran...</span>
          </div>
        ) : subjects.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            Tidak ada mata pelajaran yang berlaku untuk{" "}
            <strong>
              {selectedDept?.code} Tingkat {gradeRoman(selectedGrade)}
            </strong>
            .
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3.5">Kode</th>
                  <th className="px-5 py-3.5">Mata Pelajaran</th>
                  <th className="px-5 py-3.5">Kategori</th>
                  <th className="px-5 py-3.5">Jenjang</th>
                  <th className="px-5 py-3.5">Guru Default</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map((sub) => (
                  <tr
                    key={sub._id}
                    className={`transition hover:bg-slate-50/80 ${
                      activeSubjectId === sub._id ? "bg-blue-50/40" : ""
                    }`}
                  >
                    <td className="px-5 py-3.5 font-mono font-bold text-blue-700">
                      <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5">
                        {sub.code}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {sub.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {sub.eligibleTeachers.length} Guru Pengampu terdaftar
                        {sub.overrideCount > 0
                          ? ` • ${sub.overrideCount} override rombel`
                          : ""}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          sub.category === "Khusus Jurusan"
                            ? "border border-purple-200 bg-purple-50 text-purple-700"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {sub.category}
                        {sub.department ? ` (${sub.department.code})` : ""}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        {sub.applicableGradesLabel}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      {sub.defaultTeacher ? (
                        <span className="font-medium text-slate-800">
                          {formatTeacherLabel(sub.defaultTeacher)}
                        </span>
                      ) : (
                        <span className="italic text-slate-400">
                          Belum ditetapkan
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                          sub.status === "Sudah Ditugaskan"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : sub.status === "Belum Ditugaskan"
                              ? "border-amber-200 bg-amber-50 text-amber-700"
                              : sub.status === "Belum Ada Guru Pengampu"
                                ? "border-slate-200 bg-slate-100 text-slate-600"
                                : "border-rose-200 bg-rose-50 text-rose-700"
                        }`}
                      >
                        {sub.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => openSubjectConfig(sub)}
                        className="px-3 py-1.5 text-xs"
                        leftIcon={<Settings2 className="size-3.5" />}
                      >
                        Atur Guru
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Subject Assignment Configuration Modal */}
      {activeSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="text-xs font-semibold text-blue-600">
                  {activeSubject.code} •{" "}
                  {selectedDept
                    ? `${gradeRoman(selectedGrade)} ${selectedDept.code}`
                    : ""}
                </div>
                <h3 className="mt-0.5 text-lg font-bold text-slate-900">
                  {activeSubject.name} —{" "}
                  {selectedDept
                    ? `${gradeRoman(selectedGrade)} ${selectedDept.code}`
                    : ""}
                </h3>
                <p className="text-xs text-slate-500">
                  Tetapkan guru default kelompok dan kelola override per rombel.
                  Penugasan ini tidak membuat Kelas Mapel secara otomatis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSubjectId(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="mt-5 space-y-6">
              {activeSubject.eligibleTeachers.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-xs text-amber-900 space-y-2">
                  <div className="flex items-center gap-2 font-bold">
                    <AlertCircle className="size-4 text-amber-600" />
                    <span>Belum Ada Guru Pengampu Terdaftar</span>
                  </div>
                  <p>
                    Mata pelajaran <strong>{activeSubject.name}</strong> belum
                    memiliki asosiasi Guru Pengampu. Silakan lengkapi daftar
                    Guru Pengampu melalui menu Mata Pelajaran atau Impor Mapel
                    Excel terlebih dahulu.
                  </p>
                  <div className="pt-1 flex gap-2">
                    <Link
                      href="/admin/subjects"
                      className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
                    >
                      Buka Mata Pelajaran
                    </Link>
                    <Link
                      href="/admin/subjects/import"
                      className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-100"
                    >
                      Impor Mapel Excel
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  {/* Default Teacher Section */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                        <Users className="size-4 text-blue-600" />
                        <span>Default Guru Pengampu Kelompok</span>
                      </div>
                      {activeSubject.groupAssignmentId && (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveGroup(true)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="size-3.5" /> Hapus Penugasan
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <select
                        value={selectedDefaultTeacherId}
                        onChange={(e) =>
                          setSelectedDefaultTeacherId(e.target.value)
                        }
                        className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                      >
                        <option value="">-- Pilih Guru Default --</option>
                        {activeSubject.eligibleTeachers.map((t) => (
                          <option
                            key={t._id}
                            value={t._id}
                            disabled={!t.canTakeThisSubject}
                          >
                            {formatTeacherLabel(t)} (
                            {t.assignedSubjectCountInYear}/2 mapel
                            {!t.canTakeThisSubject ? " — Penuh" : ""})
                          </option>
                        ))}
                      </select>

                      <Button
                        type="button"
                        onClick={handleSaveDefault}
                        disabled={!selectedDefaultTeacherId || savingDefault}
                        className="bg-blue-600 text-white hover:bg-blue-700"
                        leftIcon={<Save className="size-4" />}
                      >
                        {savingDefault ? "Menyimpan..." : "Simpan Default"}
                      </Button>
                    </div>

                    <p className="text-[11px] text-slate-500">
                      Seluruh rombel pada{" "}
                      <strong>
                        {selectedDept?.code} Tingkat{" "}
                        {gradeRoman(selectedGrade)}
                      </strong>{" "}
                      (termasuk rombel baru yang ditambahkan nanti) otomatis
                      mengikuti guru default kecuali diberi override.
                    </p>

                    {confirmRemoveGroup && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 space-y-2">
                        <p className="font-bold">
                          Hapus penugasan default kelompok ini?
                        </p>
                        <p>
                          Seluruh penugasan default dan override rombel untuk{" "}
                          <strong>{activeSubject.name}</strong> pada kelompok
                          ini akan dinonaktifkan. Data mata pelajaran, guru,
                          rombel, Kelas Mapel, dan nilai tetap aman.
                        </p>
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setConfirmRemoveGroup(false)}
                            className="px-3 py-1 text-xs"
                          >
                            Batal
                          </Button>
                          <Button
                            type="button"
                            onClick={handleRemoveGroupAssignment}
                            disabled={removingGroup}
                            className="bg-rose-600 px-3 py-1 text-xs text-white hover:bg-rose-700"
                          >
                            {removingGroup ? "Menghapus..." : "Ya, Hapus"}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Rombel Overrides Table */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Daftar Rombel ({activeSubject.rombels.length})
                    </h4>

                    {activeSubject.rombels.length === 0 ? (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                        Belum ada rombel aktif untuk{" "}
                        <strong>
                          {selectedDept?.code} Tingkat{" "}
                          {gradeRoman(selectedGrade)}
                        </strong>
                        . Jika rombel baru ditambahkan nanti, rombel tersebut
                        akan otomatis mengikuti guru default.
                      </div>
                    ) : (
                      <div className="overflow-hidden rounded-xl border border-slate-200">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                              <th className="px-4 py-2.5">Rombel</th>
                              <th className="px-4 py-2.5">Guru Pengampu</th>
                              <th className="px-4 py-2.5">Status</th>
                              <th className="px-4 py-2.5 text-right">
                                Override Individual
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {activeSubject.rombels.map((rb) => (
                              <tr key={rb.classId}>
                                <td className="px-4 py-3 font-semibold text-slate-900">
                                  {rb.className}
                                </td>
                                <td className="px-4 py-3 text-slate-700">
                                  {formatTeacherLabel(rb.assignedTeacher)}
                                </td>
                                <td className="px-4 py-3">
                                  {rb.assignmentType === "OVERRIDE" ? (
                                    <span className="inline-flex rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-[11px] font-semibold text-purple-700">
                                      Override
                                    </span>
                                  ) : rb.assignmentType === "DEFAULT" ? (
                                    <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                      Mengikuti default
                                    </span>
                                  ) : (
                                    <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                                      Belum ditugaskan
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {activeSubject.groupAssignmentId ? (
                                    <div className="flex items-center justify-end gap-2">
                                      <select
                                        value={
                                          rb.isOverridden &&
                                          rb.assignedTeacher
                                            ? rb.assignedTeacher._id
                                            : ""
                                        }
                                        disabled={
                                          savingOverrideClassId === rb.classId
                                        }
                                        onChange={(e) => {
                                          if (e.target.value) {
                                            void handleSetOverride(
                                              rb.classId,
                                              e.target.value
                                            );
                                          }
                                        }}
                                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-hidden"
                                      >
                                        <option value="">
                                          Pilih override...
                                        </option>
                                        {activeSubject.eligibleTeachers.map(
                                          (t) => (
                                            <option
                                              key={t._id}
                                              value={t._id}
                                              disabled={!t.canTakeThisSubject}
                                            >
                                              {formatTeacherLabel(t)}
                                            </option>
                                          )
                                        )}
                                      </select>

                                      {rb.isOverridden && (
                                        <button
                                          type="button"
                                          disabled={
                                            savingOverrideClassId === rb.classId
                                          }
                                          onClick={() =>
                                            void handleRestoreDefault(
                                              rb.classId
                                            )
                                          }
                                          title="Kembalikan ke guru default"
                                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                        >
                                          <RotateCcw className="size-3" />{" "}
                                          Default
                                        </button>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-[11px] italic text-slate-400">
                                      Tetapkan default dahulu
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
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
