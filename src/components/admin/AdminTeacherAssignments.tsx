"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { isSpecialSubjectCategory } from "@/lib/subject-classification";
import {
  BookOpen,
  Users,
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Edit2,
  Trash2,
  X,
  ChevronRight,
  Layers,
  Inbox,
} from "lucide-react";
import { Button, Spinner } from "@/components/ui";

interface DeptRef {
  _id: string;
  name: string;
  code: string;
}

interface SubjectOption {
  _id: string;
  name: string;
  code: string;
  category?: "Umum" | "Khusus Jurusan" | "Kejuruan";
  departmentId?: DeptRef | null;
}

interface RombelOption {
  _id: string;
  name: string;
  grade: string;
  departmentId?: DeptRef | null;
}

interface SubjectAssignmentEntry {
  subjectId: string;
  subject: SubjectOption;
  rombels: Array<{
    _id: string;
    name: string;
    grade: string;
    departmentId?: DeptRef | null;
    assignmentId?: string;
  }>;
}

interface TeacherAssignmentRow {
  _id: string;
  name: string;
  kodeGuru?: string | null;
  email: string;
  nip?: string | null;
  degree?: string | null;
  loginUsername?: string | null;
  homeroomClassId?: { _id: string; name: string; grade?: string } | null;
  isActive: boolean;
  subjects: SubjectOption[];
  subjectAssignments: SubjectAssignmentEntry[];
}

type RombelOwnershipMap = Record<
  string,
  { teacherId: string; teacherName: string; assignmentId: string }
>;

const MAX_SUBJECTS_PER_TEACHER = 2;

export function AdminTeacherAssignments() {
  const searchParams = useSearchParams();
  const initialTeacherIdParam = searchParams.get("teacherId");

  const [teachers, setTeachers] = useState<TeacherAssignmentRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [rombels, setRombels] = useState<RombelOption[]>([]);
  const [rombelOwnership, setRombelOwnership] = useState<RombelOwnershipMap>(
    {}
  );
  const [activeAcademicYear, setActiveAcademicYear] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("all");

  // Assignment Editor Modal
  const [editingTeacher, setEditingTeacher] =
    useState<TeacherAssignmentRow | null>(null);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [subjectRombelMap, setSubjectRombelMap] = useState<
    Record<string, string[]>
  >({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleOpenAssignModal = useCallback((teacher: TeacherAssignmentRow) => {
    setEditingTeacher(teacher);
    const initialRombelMap: Record<string, string[]> = {};
    for (const sa of teacher.subjectAssignments || []) {
      initialRombelMap[sa.subjectId] = (sa.rombels || []).map((r) => r._id);
    }
    setSelectedSubjectIds(
      (teacher.subjectAssignments || []).map((sa) => sa.subjectId)
    );
    setSubjectRombelMap(initialRombelMap);
    setSaveError(null);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/admin/teacher-assignments");
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal memuat data penugasan guru");
      }
      setTeachers(json.data.teachers || []);
      setSubjects(json.data.subjects || []);
      setRombels(json.data.rombels || []);
      setRombelOwnership(json.data.rombelOwnership || {});
      setActiveAcademicYear(json.data.activeAcademicYear || "");
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error ? err.message : "Gagal memuat data penugasan"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/teacher-assignments");
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Gagal memuat data penugasan guru");
        }
        const loadedTeachers: TeacherAssignmentRow[] = json.data.teachers || [];
        setTeachers(loadedTeachers);
        setSubjects(json.data.subjects || []);
        setRombels(json.data.rombels || []);
        setRombelOwnership(json.data.rombelOwnership || {});
        setActiveAcademicYear(json.data.activeAcademicYear || "");
        setLoadError(null);

        if (initialTeacherIdParam) {
          const target = loadedTeachers.find(
            (t) => t._id === initialTeacherIdParam
          );
          if (target) {
            handleOpenAssignModal(target);
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Gagal memuat data penugasan"
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialTeacherIdParam, handleOpenAssignModal]);

  function getEligibleRombelsForSubject(sub?: SubjectOption): RombelOption[] {
    if (!sub) return [];
    if (!isSpecialSubjectCategory(sub.category)) return rombels;
    const subDeptId = sub.departmentId?._id ? String(sub.departmentId._id) : "";
    if (!subDeptId) return [];
    return rombels.filter(
      (r) => String(r.departmentId?._id || "") === subDeptId
    );
  }

  function handleToggleSubject(subjectId: string) {
    setSaveError(null);
    const isSelected = selectedSubjectIds.includes(subjectId);
    if (isSelected) {
      setSelectedSubjectIds((prev) => prev.filter((id) => id !== subjectId));
      setSubjectRombelMap((prev) => {
        const next = { ...prev };
        delete next[subjectId];
        return next;
      });
    } else {
      if (selectedSubjectIds.length >= MAX_SUBJECTS_PER_TEACHER) {
        setSaveError(
          `Guru hanya dapat ditugaskan maksimal ${MAX_SUBJECTS_PER_TEACHER} mata pelajaran berbeda.`
        );
        return;
      }
      setSelectedSubjectIds((prev) => [...prev, subjectId]);
      setSubjectRombelMap((prev) => ({
        ...prev,
        [subjectId]: prev[subjectId] || [],
      }));
    }
  }

  function handleToggleSubjectRombel(subjectId: string, rombelId: string) {
    setSaveError(null);
    setSubjectRombelMap((prev) => {
      const current = prev[subjectId] || [];
      const next = current.includes(rombelId)
        ? current.filter((id) => id !== rombelId)
        : [...current, rombelId];
      return {
        ...prev,
        [subjectId]: next,
      };
    });
  }

  async function handleSaveAssignments(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTeacher) return;

    if (selectedSubjectIds.length > MAX_SUBJECTS_PER_TEACHER) {
      setSaveError(
        `Guru hanya dapat ditugaskan maksimal ${MAX_SUBJECTS_PER_TEACHER} mata pelajaran berbeda.`
      );
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const subjectAssignmentsPayload = selectedSubjectIds.map((sid) => ({
        subjectId: sid,
        rombelIds: subjectRombelMap[sid] || [],
      }));

      const res = await fetch(
        `/api/admin/teacher-assignments/${editingTeacher._id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subjects: selectedSubjectIds,
            subjectAssignments: subjectAssignmentsPayload,
            academicYear: activeAcademicYear || undefined,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setSaveError(json.message || "Gagal menyimpan penugasan guru");
      } else {
        setActionNotice(
          `Penugasan mata pelajaran & rombel untuk ${editingTeacher.name} berhasil diperbarui.`
        );
        setEditingTeacher(null);
        loadData();
      }
    } catch {
      setSaveError("Terjadi kesalahan sistem saat menyimpan penugasan");
    } finally {
      setSaving(false);
    }
  }

  async function handleClearTeacherAssignments(teacher: TeacherAssignmentRow) {
    if (
      !confirm(
        `Hapus seluruh penugasan mata pelajaran dan rombel untuk ${teacher.name}?\n\nCatatan: Kelas Mapel dan riwayat pembelajaran yang sudah dibuat guru tidak akan terhapus.`
      )
    ) {
      return;
    }

    try {
      const res = await fetch(
        `/api/admin/teacher-assignments/${teacher._id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subjects: [],
            subjectAssignments: [],
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        alert(json.message || "Gagal menghapus penugasan guru");
      } else {
        setActionNotice(
          `Seluruh penugasan mata pelajaran & rombel untuk ${teacher.name} telah dihapus (riwayat kelas tetap terjaga).`
        );
        loadData();
      }
    } catch {
      alert("Terjadi kesalahan sistem saat menghapus penugasan");
    }
  }

  const filteredTeachers = useMemo(() => {
    return teachers.filter((t) => {
      if (subjectFilter !== "all") {
        const hasSubject = (t.subjectAssignments || []).some(
          (sa) => sa.subjectId === subjectFilter
        );
        if (!hasSubject) return false;
      }

      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;

      const matchName = t.name.toLowerCase().includes(q);
      const matchKode = t.kodeGuru ? t.kodeGuru.toLowerCase().includes(q) : false;
      const matchNip = t.nip ? t.nip.toLowerCase().includes(q) : false;
      const matchEmail = (t.email || "").toLowerCase().includes(q);
      const matchSubject = (t.subjectAssignments || []).some(
        (sa) =>
          sa.subject?.name?.toLowerCase().includes(q) ||
          sa.subject?.code?.toLowerCase().includes(q) ||
          (sa.rombels || []).some((r) => r.name.toLowerCase().includes(q))
      );

      return matchName || matchKode || matchNip || matchEmail || matchSubject;
    });
  }, [teachers, searchQuery, subjectFilter]);

  const totalAssignedTeachers = useMemo(
    () => teachers.filter((t) => (t.subjectAssignments?.length || 0) > 0).length,
    [teachers]
  );

  const totalRombelAssignments = useMemo(
    () =>
      teachers.reduce(
        (sum, t) =>
          sum +
          (t.subjectAssignments || []).reduce(
            (s, sa) => s + (sa.rombels?.length || 0),
            0
          ),
        0
      ),
    [teachers]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <span>Portal Admin</span>
            <ChevronRight className="size-3 text-slate-400" />
            <span className="text-blue-600 font-bold">Penugasan Mapel</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Penugasan Mapel & Rombel Guru
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            Atur penugasan mata pelajaran (maksimal 2 mapel per guru) dan
            penugasan rombel per mata pelajaran.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {activeAcademicYear && (
            <span className="hidden md:inline-flex items-center rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
              Periode: {activeAcademicYear}
            </span>
          )}
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50 transition"
          >
            <RefreshCw
              className={`size-3.5 ${
                loading ? "animate-spin text-blue-600" : "text-slate-500"
              }`}
            />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {/* Action Notice */}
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

      {/* Load Error */}
      {loadError && !loading && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-600" />
          <div className="flex-1">
            <h2 className="font-semibold text-red-900">
              Data penugasan tidak dapat dimuat
            </h2>
            <p className="mt-0.5 text-xs text-red-700">{loadError}</p>
          </div>
          <Button size="sm" onClick={loadData}>
            Coba Lagi
          </Button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Total Guru Aktif
            </span>
            <div className="mt-1 text-3xl font-extrabold text-slate-900">
              {teachers.length}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {totalAssignedTeachers} guru sudah memiliki penugasan
            </p>
          </div>
          <div className="grid size-12 place-items-center rounded-2xl bg-blue-50 text-blue-600">
            <Users className="size-6" />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Total Mata Pelajaran
            </span>
            <div className="mt-1 text-3xl font-extrabold text-purple-600">
              {subjects.length}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Maks. 2 mapel berbeda per guru
            </p>
          </div>
          <div className="grid size-12 place-items-center rounded-2xl bg-purple-50 text-purple-600">
            <BookOpen className="size-6" />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Penugasan Rombel Aktif
            </span>
            <div className="mt-1 text-3xl font-extrabold text-emerald-600">
              {totalRombelAssignments}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              1 guru pengampu per kombinasi mapel & rombel
            </p>
          </div>
          <div className="grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
            <Layers className="size-6" />
          </div>
        </div>
      </div>

      {/* Table Card */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        {/* Search & Filter Toolbar */}
        <div className="p-4 sm:p-5 border-b border-slate-200/90 flex flex-col md:flex-row md:items-center md:justify-between gap-3.5">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama guru, kode guru, NIP, mapel, atau rombel..."
              className="h-9.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-xs text-slate-800 placeholder-slate-400 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-blue-500"
            >
              <option value="all">Semua Mata Pelajaran</option>
              {subjects.map((sub) => (
                <option key={sub._id} value={sub._id}>
                  {sub.name} ({sub.code})
                </option>
              ))}
            </select>

            {(searchQuery || subjectFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSubjectFilter("all");
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-6">Guru Pengajar</th>
                <th className="py-3.5 px-6">Penugasan Mapel & Rombel</th>
                <th className="py-3.5 px-6">Kuota Mapel</th>
                <th className="py-3.5 px-6 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-400">
                    <Spinner size="md" />
                    <span className="ml-2">Memuat penugasan guru...</span>
                  </td>
                </tr>
              ) : filteredTeachers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-16 text-center">
                    <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-400 mb-3">
                      <Inbox className="size-6" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-800">
                      Tidak ada data guru yang cocok
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Coba sesuaikan kata kunci pencarian atau filter mata
                      pelajaran.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredTeachers.map((t) => {
                  const subCount = t.subjectAssignments?.length || 0;
                  return (
                    <tr
                      key={t._id}
                      className="hover:bg-slate-50/80 transition"
                    >
                      <td className="py-4 px-6 align-top">
                        <div className="flex items-center gap-3">
                          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-purple-100 text-xs font-bold text-purple-700">
                            {t.name.substring(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900">
                              {t.name}
                              {t.degree ? `, ${t.degree}` : ""}
                              {t.kodeGuru ? (
                                <span className="ml-1.5 inline-flex rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-indigo-700 border border-indigo-200">
                                  {t.kodeGuru}
                                </span>
                              ) : null}
                            </div>
                            <div className="text-xs text-slate-500 font-mono">
                              {t.nip ? `NIP. ${t.nip}` : t.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-6 align-top">
                        <div className="flex flex-col gap-2">
                          {t.subjectAssignments &&
                          t.subjectAssignments.length > 0 ? (
                            t.subjectAssignments.map((sa) => (
                              <div
                                key={sa.subjectId}
                                className="flex flex-wrap items-center gap-1.5"
                              >
                                <span className="inline-flex rounded-md bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 border border-blue-200">
                                  {sa.subject?.name}
                                </span>
                                {sa.rombels && sa.rombels.length > 0 ? (
                                  sa.rombels.map((r) => (
                                    <span
                                      key={r._id}
                                      className="inline-flex rounded-md bg-purple-50 px-2 py-0.5 text-[11px] font-semibold text-purple-700 border border-purple-200"
                                    >
                                      {r.name}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-[11px] text-amber-600 italic">
                                    (Belum ada rombel)
                                  </span>
                                )}
                              </div>
                            ))
                          ) : (
                            <span className="text-xs text-slate-400 italic">
                              Belum ada penugasan mapel
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-6 align-top">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold border ${
                            subCount >= MAX_SUBJECTS_PER_TEACHER
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : subCount > 0
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-slate-100 text-slate-500 border-slate-200"
                          }`}
                        >
                          {subCount} / {MAX_SUBJECTS_PER_TEACHER} Mapel
                        </span>
                      </td>

                      <td className="py-4 px-6 align-top text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenAssignModal(t)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition"
                            title="Atur Penugasan Mapel & Rombel"
                          >
                            <Edit2 className="size-3.5" />
                            <span>Atur Penugasan</span>
                          </button>
                          {subCount > 0 && (
                            <button
                              type="button"
                              onClick={() => handleClearTeacherAssignments(t)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                              title="Hapus Semua Penugasan Guru Ini"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Penugasan Mapel & Penugasan Rombel per Mata Pelajaran Modal */}
      {editingTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Penugasan Mapel & Rombel — {editingTeacher.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Pilih maksimal {MAX_SUBJECTS_PER_TEACHER} mata pelajaran yang
                  diampu, lalu tentukan rombel untuk setiap mata pelajaran.
                  Kelas Mapel tetap dibuat mandiri oleh guru.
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

            {saveError && (
              <div className="mt-4 flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                <AlertCircle className="size-4 shrink-0" />
                <span>{saveError}</span>
              </div>
            )}

            <form onSubmit={handleSaveAssignments} className="mt-4 space-y-5">
              {/* Section 1: Penugasan Mapel */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                    Penugasan Mapel (Mata Pelajaran yang Diampu)
                  </label>
                  <span
                    className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                      selectedSubjectIds.length >= MAX_SUBJECTS_PER_TEACHER
                        ? "bg-amber-50 text-amber-700 border border-amber-200"
                        : "bg-blue-50 text-blue-700"
                    }`}
                  >
                    {selectedSubjectIds.length} / {MAX_SUBJECTS_PER_TEACHER}{" "}
                    Mapel Terpilih
                  </span>
                </div>

                <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-200 p-2 grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50/50">
                  {subjects.length === 0 ? (
                    <p className="text-xs text-slate-400 col-span-2 text-center py-4">
                      Belum ada data mata pelajaran.
                    </p>
                  ) : (
                    subjects.map((sub) => {
                      const isChecked = selectedSubjectIds.includes(sub._id);
                      const isDisabledByMax =
                        !isChecked &&
                        selectedSubjectIds.length >= MAX_SUBJECTS_PER_TEACHER;
                      return (
                        <label
                          key={sub._id}
                          className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs transition ${
                            isDisabledByMax
                              ? "bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-70"
                              : isChecked
                              ? "bg-blue-50/80 border-blue-400 text-blue-900 font-medium cursor-pointer"
                              : "bg-white border-slate-200 text-slate-700 hover:border-slate-300 cursor-pointer"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={isDisabledByMax}
                            onChange={() => handleToggleSubject(sub._id)}
                            className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="truncate font-semibold">
                              {sub.name}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {sub.code} &bull;{" "}
                              {isSpecialSubjectCategory(sub.category)
                                ? `Khusus Jurusan (${sub.departmentId?.code || "-"})`
                                : "Umum (lintas jurusan)"}
                            </div>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Setiap guru dapat mengampu maksimal {MAX_SUBJECTS_PER_TEACHER}{" "}
                  mata pelajaran berbeda.
                </p>
              </div>

              {/* Section 2: Penugasan Rombel per Mata Pelajaran */}
              {selectedSubjectIds.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                    Penugasan Rombel per Mata Pelajaran
                  </label>
                  {selectedSubjectIds.map((sid) => {
                    const sub = subjects.find((s) => s._id === sid);
                    const eligibleRombels = getEligibleRombelsForSubject(sub);
                    const selectedRombelIds = subjectRombelMap[sid] || [];

                    return (
                      <div
                        key={sid}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-slate-900">
                              {sub?.name || "Mata Pelajaran"}{" "}
                              <span className="font-mono text-[10px] text-slate-500">
                                ({sub?.code})
                              </span>
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {isSpecialSubjectCategory(sub?.category)
                                ? `Mapel Khusus Jurusan — Hanya rombel jurusan ${
                                    sub?.departmentId?.code || "terkait"
                                  }`
                                : "Mapel Umum — Dapat ditugaskan ke rombel seluruh jurusan"}
                            </p>
                          </div>
                          <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[10px] font-bold text-blue-800">
                            {selectedRombelIds.length} Rombel
                          </span>
                        </div>

                        {eligibleRombels.length === 0 ? (
                          <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                            Tidak ada rombel aktif yang sesuai untuk mata
                            pelajaran ini.
                          </p>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
                            {eligibleRombels.map((r) => {
                              const isRombelChecked =
                                selectedRombelIds.includes(r._id);
                              const owner =
                                rombelOwnership[`${sid}__${r._id}`];
                              const isOwnedByOther =
                                Boolean(owner) &&
                                owner.teacherId !== editingTeacher._id;

                              return (
                                <label
                                  key={r._id}
                                  className={`flex flex-col gap-0.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                                    isOwnedByOther
                                      ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed opacity-75"
                                      : isRombelChecked
                                      ? "border-blue-500 bg-blue-50 text-blue-900 font-semibold cursor-pointer"
                                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
                                  }`}
                                  title={
                                    isOwnedByOther
                                      ? `Sudah ditugaskan ke ${owner.teacherName}`
                                      : r.name
                                  }
                                >
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={isRombelChecked}
                                      disabled={isOwnedByOther}
                                      onChange={() => {
                                        if (isOwnedByOther) return;
                                        handleToggleSubjectRombel(sid, r._id);
                                      }}
                                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 size-3.5"
                                    />
                                    <span className="truncate">{r.name}</span>
                                  </div>
                                  {isOwnedByOther && (
                                    <span className="pl-5 text-[10px] text-amber-700 truncate">
                                      Diampu: {owner.teacherName}
                                    </span>
                                  )}
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Footer Actions */}
              <div className="mt-6 flex justify-end gap-3 pt-4 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingTeacher(null)}
                  disabled={saving}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  {saving ? "Menyimpan..." : "Simpan Penugasan"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
