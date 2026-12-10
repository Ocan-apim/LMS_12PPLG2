"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Search,
  Plus,
  Filter,
  Users,
  GraduationCap,
  Edit2,
  Trash2,
  X,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Download,
  Upload,
} from "lucide-react";
import { Button, Spinner } from "@/components/ui";

interface TeacherItem {
  _id: string;
  name: string;
  email: string;
  loginUsername?: string;
  isActivated?: boolean;
  mustChangePassword?: boolean;
  kodeGuru?: string;
  nip?: string;
  degree?: string;
  lastEducation?: string;
  subjects?: Array<{
    _id: string;
    name: string;
    code: string;
    category?: "Umum" | "Kejuruan";
    departmentId?: { _id: string; name: string; code: string } | null;
  }>;
  subjectAssignments?: Array<{
    subjectId: string;
    subject: {
      _id: string;
      name: string;
      code: string;
      category?: "Umum" | "Kejuruan";
      departmentId?: { _id: string; name: string; code: string } | null;
    };
    rombels: Array<{
      _id: string;
      name: string;
      grade: string;
      departmentId?: { _id: string; name: string; code: string } | null;
    }>;
  }>;
  departmentId?: { _id: string; name: string; code: string };
  isHomeroomTeacher?: boolean;
  homeroomClassId?: { _id: string; name: string };
  joinDate?: string;
  tahunBergabung?: string;
}

interface SubjectOption {
  _id: string;
  name: string;
  code: string;
  category?: "Umum" | "Kejuruan";
  departmentId?: { _id: string; name: string; code: string } | null;
}

interface DeptOption {
  _id: string;
  name: string;
  code: string;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export default function AdminTeachersPage() {
  const [teachers, setTeachers] = useState<TeacherItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [departments, setDepartments] = useState<DeptOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Applied Filters
  const [search, setSearch] = useState("");
  const [selectedSubject, setSelectedSubject] = useState("all");
  const [selectedDepartment, setSelectedDepartment] = useState("all");
  const [sortAlphabet, setSortAlphabet] = useState("name");
  const [selectedJoinYear, setSelectedJoinYear] = useState("all");
  const [selectedJoinDate, setSelectedJoinDate] = useState<string | null>(null);

  // Drawer & Draft Filter State
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [tempSubject, setTempSubject] = useState("all");
  const [tempDepartment, setTempDepartment] = useState("all");
  const [tempSort, setTempSort] = useState("name");
  const [tempJoinYear, setTempJoinYear] = useState("all");
  const [tempJoinDate, setTempJoinDate] = useState<string | null>(null);
  const [calendarDate, setCalendarDate] = useState(new Date(2024, 1, 1)); // February 2024 default

  // Delete modal & impact summary state (Task 1)
  const [deleteTarget, setDeleteTarget] = useState<TeacherItem | null>(null);
  const [deleteSummary, setDeleteSummary] = useState<{
    classCount: number;
    materialCount: number;
    assignmentCount: number;
    quizCount: number;
    submissionCount: number;
    gradedSubmissionCount: number;
    hasHistoricalRecords: boolean;
  } | null>(null);
  const [loadingDeleteSummary, setLoadingDeleteSummary] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  async function handleExportExcel() {
    setExporting(true);
    try {
      const res = await fetch("/api/admin/teachers/export", {
        cache: "no-store",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.message || "Gagal mengekspor data guru");
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Data_Guru.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal mengekspor data guru");
    } finally {
      setExporting(false);
    }
  }

  // Edit modal
  const [editingTeacher, setEditingTeacher] = useState<TeacherItem | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    kodeGuru: "",
    nip: "",
    degree: "",
    tahunBergabung: "",
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  function handleOpenEditModal(teacher: TeacherItem) {
    setEditingTeacher(teacher);
    setEditForm({
      name: teacher.name || "",
      kodeGuru: teacher.kodeGuru || "",
      nip: teacher.nip || "",
      degree: teacher.degree || "",
      tahunBergabung:
        teacher.tahunBergabung ||
        (teacher.joinDate ? new Date(teacher.joinDate).getFullYear().toString() : ""),
    });
    setEditError(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTeacher) return;
    if (!editForm.name.trim()) {
      setEditError("Nama lengkap wajib diisi");
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/admin/teachers/${editingTeacher._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editForm.name.trim(),
          kodeGuru: editForm.kodeGuru.trim(),
          nip: editForm.nip.trim(),
          degree: editForm.degree.trim(),
          tahunBergabung: editForm.tahunBergabung.trim(),
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setEditError(json.message || "Gagal menyimpan perubahan");
      } else {
        setEditingTeacher(null);
        loadData();
      }
    } catch {
      setEditError("Terjadi kesalahan sistem saat menyimpan perubahan");
    } finally {
      setSavingEdit(false);
    }
  }

  // Manage Password Modal State
  const [managePasswordTeacher, setManagePasswordTeacher] = useState<TeacherItem | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [requireActivationOnReset, setRequireActivationOnReset] = useState(true);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");

  async function handleOpenDeleteModal(teacher: TeacherItem) {
    setDeleteTarget(teacher);
    setDeleteSummary(null);
    setDeleteError(null);
    setLoadingDeleteSummary(true);
    try {
      const res = await fetch(`/api/admin/teachers/${teacher._id}`);
      const json = await res.json();
      if (res.ok && json.success && json.deletionSummary) {
        setDeleteSummary(json.deletionSummary);
      } else if (res.ok && json.success && json.data?.deletionSummary) {
        setDeleteSummary(json.data.deletionSummary);
      } else {
        setDeleteSummary({
          classCount: 0,
          materialCount: 0,
          assignmentCount: 0,
          quizCount: 0,
          submissionCount: 0,
          gradedSubmissionCount: 0,
          hasHistoricalRecords: false,
        });
      }
    } catch {
      setDeleteSummary({
        classCount: 0,
        materialCount: 0,
        assignmentCount: 0,
        quizCount: 0,
        submissionCount: 0,
        gradedSubmissionCount: 0,
        hasHistoricalRecords: false,
      });
    } finally {
      setLoadingDeleteSummary(false);
    }
  }

  async function handleSavePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!managePasswordTeacher) return;
    if (!newPassword.trim() || newPassword.trim().length < 6) {
      setPasswordError("Password baru minimal 6 karakter");
      return;
    }

    setSavingPassword(true);
    setPasswordError("");
    setPasswordSuccess("");
    try {
      const res = await fetch(`/api/admin/teachers/${managePasswordTeacher._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: newPassword.trim(),
          requireActivation: requireActivationOnReset,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setPasswordError(json.message || "Gagal memperbarui password");
      } else {
        setPasswordSuccess(`Password akun ${managePasswordTeacher.name} berhasil diperbarui!`);
        loadData();
        setTimeout(() => {
          setManagePasswordTeacher(null);
          setNewPassword("");
          setPasswordSuccess("");
        }, 1200);
      }
    } catch {
      setPasswordError("Terjadi kesalahan sistem saat menyimpan password");
    } finally {
      setSavingPassword(false);
    }
  }

  function handleOpenFilterDrawer() {
    setTempSubject(selectedSubject);
    setTempDepartment(selectedDepartment);
    setTempSort(sortAlphabet);
    setTempJoinYear(selectedJoinYear);
    setTempJoinDate(selectedJoinDate);
    setIsFilterModalOpen(true);
  }

  function handleApplyFilter() {
    setSelectedSubject(tempSubject);
    setSelectedDepartment(tempDepartment);
    setSortAlphabet(tempSort);
    setSelectedJoinYear(tempJoinYear);
    setSelectedJoinDate(tempJoinDate);
    setIsFilterModalOpen(false);
  }

  function handleResetFilter() {
    setTempSubject("all");
    setTempDepartment("all");
    setTempSort("name");
    setTempJoinYear("all");
    setTempJoinDate(null);

    setSelectedSubject("all");
    setSelectedDepartment("all");
    setSortAlphabet("name");
    setSelectedJoinYear("all");
    setSelectedJoinDate(null);
    setIsFilterModalOpen(false);
  }

  async function loadData() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (selectedSubject !== "all") params.set("subjectId", selectedSubject);
      if (selectedDepartment !== "all") params.set("departmentId", selectedDepartment);
      if (selectedJoinYear !== "all") params.set("joinYear", selectedJoinYear);
      if (sortAlphabet) params.set("sort", sortAlphabet);

      const [teacherRes, subjectRes, deptRes] = await Promise.all([
        fetch(`/api/admin/teachers?${params.toString()}`),
        fetch("/api/admin/subjects"),
        fetch("/api/admin/departments"),
      ]);

      const [teacherJson, subjectJson, deptJson] = await Promise.all([
        teacherRes.json(),
        subjectRes.json(),
        deptRes.json(),
      ]);

      if (teacherJson.success) setTeachers(teacherJson.data);
      if (subjectJson.success) setSubjects(subjectJson.data);
      if (deptJson.success) setDepartments(deptJson.data);
    } catch (err) {
      console.error("Gagal memuat data guru:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [search, selectedSubject, selectedDepartment, selectedJoinYear, sortAlphabet]);

  async function handleDeleteTeacher() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/admin/teachers/${deleteTarget._id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setDeleteError(json.message || "Gagal menghapus data guru");
      } else {
        setActionNotice(
          json.message ||
            `Akun guru ${deleteTarget.name} dan Kelas Mapel terkait berhasil dihapus.`
        );
        setDeleteTarget(null);
        setDeleteSummary(null);
        loadData();
      }
    } catch {
      setDeleteError("Terjadi kesalahan sistem saat menghapus data guru");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Header matching Figma Learnix */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Manajemen Guru</h1>
          <p className="text-sm text-slate-500">
            Kelola data akun dan profil seluruh tenaga pendidik di sistem.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition shadow-xs disabled:opacity-50"
          >
            <Download className="size-4 text-slate-500" />
            {exporting ? "Mengekspor..." : "Ekspor Excel"}
          </button>
          <Link
            href="/admin/teachers/import"
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition shadow-xs"
          >
            <Upload className="size-4 text-slate-500" />
            Impor Guru
          </Link>
          <Link
            href="/admin/teachers/new"
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition shadow-xs"
          >
            <Plus className="size-4" />
            Tambah Guru
          </Link>
        </div>
      </div>

      {actionNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 shadow-xs"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            <span>{actionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="rounded-lg p-1 text-emerald-600 hover:bg-emerald-100 transition"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* Stats Cards matching Image 2 Top-Left */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex size-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Users className="size-6" />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">TOTAL GURU</div>
            <div className="text-2xl font-bold text-slate-800">{teachers.length}</div>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex size-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <GraduationCap className="size-6" />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">WALI KELAS AKTIF</div>
            <div className="text-2xl font-bold text-slate-800">
              {teachers.filter((t) => t.isHomeroomTeacher).length}
            </div>
          </div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari guru berdasarkan nama, kode guru, atau NIP..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-4 text-sm text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-hidden"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleOpenFilterDrawer}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            <Filter className="size-4 text-slate-500" />
            Filter Guru
          </button>
        </div>
      </div>

      {/* Teachers Table matching Image 2 Top-Left */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="py-3.5 px-6">Nama Guru</th>
              <th className="py-3.5 px-6">Kode Guru</th>
              <th className="py-3.5 px-6">NIP</th>
              <th className="py-3.5 px-6">Mata Pelajaran</th>
              <th className="py-3.5 px-6">Status / Wali Kelas</th>
              <th className="py-3.5 px-6 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {loading ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-slate-400">
                  <Spinner size="md" />
                  <span className="ml-2">Memuat data guru...</span>
                </td>
              </tr>
            ) : teachers.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-slate-500">
                  Tidak ada guru yang sesuai dengan pencarian.
                </td>
              </tr>
            ) : (
              teachers.map((t) => (
                <tr key={t._id} className="hover:bg-slate-50/80 transition">
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-3">
                      <div className="flex size-9 items-center justify-center rounded-full bg-purple-100 text-xs font-bold text-purple-700">
                        {t.name.substring(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900">
                          {t.name}
                          {t.degree ? `, ${t.degree}` : ""}
                        </div>
                        <div className="text-xs text-slate-400">{t.email}</div>
                        <div className="mt-0.5 text-[11px] font-mono text-blue-600">
                          Username: {t.loginUsername || "-"}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-4 px-6 font-mono text-xs">
                    {t.kodeGuru ? (
                      <span className="inline-flex rounded-md bg-indigo-50 px-2.5 py-1 font-bold text-indigo-700 border border-indigo-200">
                        {t.kodeGuru}
                      </span>
                    ) : (
                      <span className="text-slate-400 italic font-sans">Belum ada</span>
                    )}
                  </td>
                  <td className="py-4 px-6 font-mono text-xs text-slate-700">
                    {t.nip || "-"}
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex flex-col gap-1.5">
                      {t.subjectAssignments && t.subjectAssignments.length > 0 ? (
                        t.subjectAssignments.map((sa) => (
                          <div key={sa.subjectId} className="flex flex-wrap items-center gap-1">
                            <span className="inline-flex rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 border border-blue-200">
                              {sa.subject?.name}
                            </span>
                            {sa.rombels && sa.rombels.length > 0 && (
                              <span className="text-[11px] text-slate-500">
                                ({sa.rombels.map((r) => r.name).join(", ")})
                              </span>
                            )}
                          </div>
                        ))
                      ) : t.subjects && t.subjects.length > 0 ? (
                        t.subjects.map((s) => (
                          <span
                            key={s._id}
                            className="inline-flex rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 border border-blue-200"
                          >
                            {s.name}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-slate-400 italic">Belum diatur</span>
                      )}
                    </div>
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex flex-col items-start gap-1">
                      {t.isActivated === false || t.mustChangePassword === true ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 border border-amber-200">
                          <AlertCircle className="size-3" /> Belum Diaktivasi
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="size-3" /> Aktif
                        </span>
                      )}
                      {t.isHomeroomTeacher && t.homeroomClassId ? (
                        <span className="inline-flex rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 border border-blue-200">
                          Wali {t.homeroomClassId.name}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">Guru Pengajar</span>
                      )}
                    </div>
                  </td>
                  <td className="py-4 px-6 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => {
                          setManagePasswordTeacher(t);
                          setNewPassword("");
                          setPasswordError("");
                          setPasswordSuccess("");
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-600 transition"
                        title="Kelola Password Guru"
                      >
                        <KeyRound className="size-4" />
                      </button>
                      <button
                        onClick={() => handleOpenEditModal(t)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600 transition"
                        title="Edit Data Guru"
                      >
                        <Edit2 className="size-4" />
                      </button>
                      <button
                        onClick={() => handleOpenDeleteModal(t)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                        title="Hapus Guru"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Filter Right Drawer matching Screenshot */}
      {isFilterModalOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop overlay */}
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
            onClick={() => setIsFilterModalOpen(false)}
          />

          {/* Right Sliding Drawer */}
          <div className="relative z-10 w-80 max-w-full bg-white shadow-2xl flex flex-col justify-between border-l border-slate-200 animate-in slide-in-from-right duration-200">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Filter Guru</h3>
              <button
                type="button"
                onClick={() => setIsFilterModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="size-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {/* 1. PILIH MAPEL */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  PILIH MAPEL
                </label>
                <div className="relative">
                  <select
                    value={tempSubject}
                    onChange={(e) => setTempSubject(e.target.value)}
                    className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 pr-10 focus:border-blue-600 focus:outline-hidden"
                  >
                    <option value="all">Semua Mapel</option>
                    {subjects.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                </div>
              </div>

              {/* 2. PILIH JURUSAN */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  PILIH JURUSAN
                </label>
                <div className="relative">
                  <select
                    value={tempDepartment}
                    onChange={(e) => setTempDepartment(e.target.value)}
                    className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 pr-10 focus:border-blue-600 focus:outline-hidden"
                  >
                    <option value="all">Semua Jurusan</option>
                    {departments.map((d) => (
                      <option key={d._id} value={d._id}>
                        {d.code} - {d.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                </div>
              </div>

              {/* 3. URUTKAN BERDASARKAN */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  URUTKAN BERDASARKAN
                </label>
                <div className="relative">
                  <select
                    value={tempSort}
                    onChange={(e) => setTempSort(e.target.value)}
                    className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 pr-10 focus:border-blue-600 focus:outline-hidden"
                  >
                    <option value="name">Alfabet (A - Z)</option>
                    <option value="name_desc">Alfabet (Z - A)</option>
                    <option value="nip">Nomor Induk Pegawai (NIP)</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                </div>
              </div>

              {/* 4. TAHUN BERGABUNG */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    TAHUN BERGABUNG
                  </label>
                  {tempJoinYear !== "all" && (
                    <button
                      type="button"
                      onClick={() => {
                        setTempJoinYear("all");
                        setTempJoinDate(null);
                      }}
                      className="text-[11px] text-blue-600 hover:underline"
                    >
                      Reset Tahun
                    </button>
                  )}
                </div>

                {/* Calendar Card matching Screenshot */}
                <div className="rounded-lg border border-slate-300 bg-white p-3 shadow-xs">
                  {/* Calendar Top Bar */}
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                    <button
                      type="button"
                      onClick={() =>
                        setCalendarDate(
                          new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1)
                        )
                      }
                      className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                    >
                      <ChevronLeft className="size-3.5" />
                    </button>
                    <span className="text-xs font-semibold text-slate-700">
                      {MONTH_NAMES[calendarDate.getMonth()]} {calendarDate.getFullYear()}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCalendarDate(
                          new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1)
                        )
                      }
                      className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                    >
                      <ChevronRight className="size-3.5" />
                    </button>
                  </div>

                  {/* Day Initials: M T W T F S S */}
                  <div className="grid grid-cols-7 text-center text-[10px] font-bold text-slate-400 mb-1.5">
                    <span>M</span>
                    <span>T</span>
                    <span>W</span>
                    <span>T</span>
                    <span>F</span>
                    <span>S</span>
                    <span>S</span>
                  </div>

                  {/* Day Numbers Grid */}
                  <div className="grid grid-cols-7 gap-1 text-center text-xs">
                    {Array.from({
                      length: (new Date(calendarDate.getFullYear(), calendarDate.getMonth(), 1).getDay() + 6) % 7,
                    }).map((_, i) => (
                      <span key={`empty-${i}`} />
                    ))}
                    {Array.from({
                      length: new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 0).getDate(),
                    }).map((_, i) => {
                      const dayNum = i + 1;
                      const isSelected =
                        tempJoinYear === String(calendarDate.getFullYear()) &&
                        (tempJoinDate === null ||
                          tempJoinDate ===
                            `${calendarDate.getFullYear()}-${calendarDate.getMonth() + 1}-${dayNum}`);
                      return (
                        <button
                          key={dayNum}
                          type="button"
                          onClick={() => {
                            setTempJoinYear(String(calendarDate.getFullYear()));
                            setTempJoinDate(
                              `${calendarDate.getFullYear()}-${calendarDate.getMonth() + 1}-${dayNum}`
                            );
                          }}
                          className={`size-7 mx-auto flex items-center justify-center rounded-md transition text-xs ${
                            isSelected
                              ? "bg-blue-600 text-white font-bold shadow-xs"
                              : "text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {dayNum}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="p-4 border-t border-slate-100 bg-white flex gap-3">
              <button
                type="button"
                onClick={handleResetFilter}
                className="flex-1 rounded-lg border border-slate-300 py-2.5 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition text-center"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={handleApplyFilter}
                className="flex-1 rounded-lg bg-blue-600 hover:bg-blue-700 py-2.5 px-4 text-xs font-semibold text-white transition shadow-xs text-center"
              >
                Terapkan Filter
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Teacher Modal */}
      {editingTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Edit Data Guru</h3>
                <p className="text-xs text-slate-500">
                  Ubah informasi profil dan identitas akun pengajar. Penugasan mapel & rombel dikelola di menu Penugasan Mapel.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTeacher(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
              >
                <X className="size-5" />
              </button>
            </div>

            {editError && (
              <div className="mt-4 rounded-lg bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Lengkap <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kode Guru (2 Digit)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={editForm.kodeGuru}
                    placeholder="Contoh: 04, 88"
                    onChange={(e) => setEditForm({ ...editForm, kodeGuru: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-800 focus:border-blue-600 focus:outline-hidden"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Tepat 2 digit angka (misal: 04, 88). Angka 0 di depan dipertahankan.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    NIP (Nomor Induk Pegawai)
                  </label>
                  <input
                    type="text"
                    value={editForm.nip}
                    onChange={(e) => setEditForm({ ...editForm, nip: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Gelar (Opsional)
                  </label>
                  <input
                    type="text"
                    value={editForm.degree}
                    placeholder="Contoh: S.Pd, M.Kom"
                    onChange={(e) => setEditForm({ ...editForm, degree: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Tahun Bergabung
                    </label>
                    <span className="text-[10px] text-slate-400 font-medium">
                      (Tidak dapat diubah)
                    </span>
                  </div>
                  <input
                    type="number"
                    value={editForm.tahunBergabung}
                    disabled
                    placeholder="Contoh: 2024"
                    className="w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-500 cursor-not-allowed focus:outline-hidden"
                  />
                </div>

                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Username Login Akun
                    </label>
                    <span className="text-[10px] text-slate-400 font-medium">
                      (Terpisah dari Nama Resmi)
                    </span>
                  </div>
                  <input
                    type="text"
                    value={editingTeacher.loginUsername || "-"}
                    disabled
                    className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-xs text-slate-600 cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-6 flex justify-end gap-3 pt-4 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingTeacher(null)}
                  disabled={savingEdit}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={savingEdit}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-medium"
                >
                  {savingEdit ? "Menyimpan..." : "Simpan Perubahan"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal (Task 1) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <Trash2 className="size-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Hapus Akun Guru?
                </h3>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  Apakah Anda yakin ingin menghapus akun guru ini? Tindakan ini
                  juga akan menghapus seluruh Kelas Mapel yang terhubung dengan
                  guru tersebut beserta data kelas terkait. Data yang terhapus
                  mungkin tidak dapat dipulihkan.
                </p>
              </div>
            </div>

            {deleteError && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                <AlertCircle className="size-4 shrink-0" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                <span className="font-semibold text-slate-500">Akun Guru:</span>
                <span className="font-bold text-slate-900">
                  {deleteTarget.name}
                  {deleteTarget.degree ? `, ${deleteTarget.degree}` : ""}
                </span>
              </div>

              {loadingDeleteSummary ? (
                <div className="flex items-center justify-center gap-2 py-3 text-slate-500">
                  <Spinner size="sm" />
                  <span>Memeriksa Kelas Mapel dan data terkait...</span>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Kelas Mapel terkait:</span>
                    <span className="font-bold text-slate-900">
                      {deleteSummary?.classCount ?? 0} kelas
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Materi:</span>
                    <span className="font-bold text-slate-900">
                      {deleteSummary?.materialCount ?? 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Tugas:</span>
                    <span className="font-bold text-slate-900">
                      {deleteSummary?.assignmentCount ?? 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Kuis:</span>
                    <span className="font-bold text-slate-900">
                      {deleteSummary?.quizCount ?? 0}
                    </span>
                  </div>
                  {(deleteSummary?.submissionCount ?? 0) > 0 && (
                    <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800 leading-relaxed">
                      <strong>Perlindungan Riwayat Akademik:</strong> Ditemukan{" "}
                      <strong>{deleteSummary?.submissionCount}</strong> submisi
                      siswa ({deleteSummary?.gradedSubmissionCount ?? 0}{" "}
                      dinilai). Kelas dengan riwayat nilai siswa akan
                      dinonaktifkan/diarsipkan agar nilai siswa tidak hilang.
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                disabled={deleting}
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteSummary(null);
                  setDeleteError(null);
                }}
              >
                Batal
              </Button>
              <Button
                type="button"
                onClick={handleDeleteTeacher}
                disabled={deleting || loadingDeleteSummary}
                className="bg-rose-600 hover:bg-rose-700 text-white font-semibold"
              >
                {deleting ? "Menghapus..." : "Hapus Guru dan Kelas"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Manage Password Modal */}
      {managePasswordTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <KeyRound className="size-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900">Kelola Password Guru</h3>
                  <p className="text-xs text-slate-500">{managePasswordTeacher.name}</p>
                </div>
              </div>
              <button
                onClick={() => setManagePasswordTeacher(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSavePassword} className="mt-4 space-y-4">
              {passwordError && (
                <div className="flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{passwordError}</span>
                </div>
              )}

              {passwordSuccess && (
                <div className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span>{passwordSuccess}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Password Baru <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Masukkan password baru (minimal 6 karakter)"
                  required
                  minLength={6}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-hidden"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Password ini dapat digunakan oleh guru bersangkutan untuk login.
                </p>
              </div>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireActivationOnReset}
                  onChange={(e) => setRequireActivationOnReset(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>
                  Wajibkan aktivasi ulang / ganti password saat guru login pertama kali dengan password baru ini
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setManagePasswordTeacher(null)}
                  disabled={savingPassword}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={savingPassword}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-medium"
                >
                  {savingPassword ? "Menyimpan..." : "Simpan Password Baru"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
