"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Search,
  Users,
  GraduationCap,
  UserCheck,
  Edit2,
  Trash2,
  X,
  AlertCircle,
  Lightbulb,
  Eye,
  Archive,
  RefreshCw,
  BookOpen,
  CheckCircle2,
  Lock,
} from "lucide-react";
import {
  Button,
  Spinner,
} from "@/components/ui";
import { SharedClassDetail } from "@/components/class/SharedClassDetail";
import {
  generateNextRombels,
  MAX_BULK_ROMBEL_COUNT,
  MAX_ROMBEL_CAPACITY,
  MIN_BULK_ROMBEL_COUNT,
  MIN_ROMBEL_CAPACITY,
  type ExistingClassSummary,
} from "@/lib/bulk-rombel";

interface ClassItem {
  _id: string;
  name: string;
  grade: string;
  parallelNumber: number;
  academicYear: string;
  maxCapacity: number;
  studentCount: number;
  departmentId?: { _id: string; name: string; code: string };
  homeroomTeacherId?: { _id: string; name: string; nip?: string; degree?: string };
}

interface TeacherOption {
  _id: string;
  name: string;
  kodeGuru?: string;
  nip?: string;
  degree?: string;
  isHomeroomTeacher?: boolean;
}

interface DeptOption {
  _id: string;
  name: string;
  code: string;
  maxClasses: number;
}

interface EnrolledStudentInfo {
  _id: string;
  name: string;
  nis?: string;
  nisn?: string;
  email: string;
  password?: string;
  gender?: string;
  birthPlace?: string;
  birthDate?: string;
}

interface LegacyCourseClassItem {
  _id: string;
  name: string;
  code: string;
  teacherName: string;
  category: string;
  studentCount: number;
  academicYear: string;
}

interface OrphanedCourseClassItem {
  _id: string;
  name: string;
  code: string;
  rombelId: string | null;
  rombelName: string;
  academicYear: string;
  studentCount: number;
  assignmentCount: number;
  quizCount: number;
  submissionCount: number;
  gradedSubmissionCount: number;
  studentCommentCount: number;
  isActive: boolean;
}

interface ArchivedCourseClassItem {
  _id: string;
  name: string;
  code: string;
  subjectId: string | null;
  subjectName: string;
  subjectCode: string;
  category: string;
  teacherId: string | null;
  teacherName: string;
  isOrphaned: boolean;
  rombelId: string | null;
  rombelName: string;
  academicYear: string;
  studentCount: number;
  assignmentCount: number;
  quizCount: number;
  materialCount: number;
  submissionCount: number;
  gradedSubmissionCount: number;
  studentCommentCount: number;
  archivedAt: string | null;
}

export default function AdminClassesPage() {
  const [activeView, setActiveView] = useState<"active" | "archived">("active");
  const [selectedArchivedCourseId, setSelectedArchivedCourseId] = useState<string | null>(null);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [legacyCourseClasses, setLegacyCourseClasses] = useState<LegacyCourseClassItem[]>([]);
  const [orphanedCourseClasses, setOrphanedCourseClasses] = useState<OrphanedCourseClassItem[]>([]);
  const [archivedCourseClasses, setArchivedCourseClasses] = useState<ArchivedCourseClassItem[]>([]);
  const [selectedRombelForLegacy, setSelectedRombelForLegacy] = useState<Record<string, string>>({});
  const [assigningLegacyId, setAssigningLegacyId] = useState<string | null>(null);
  const [restoringArchivedId, setRestoringArchivedId] = useState<string | null>(null);
  const [permanentDeleteTarget, setPermanentDeleteTarget] = useState<ArchivedCourseClassItem | null>(null);
  const [permanentDeleting, setPermanentDeleting] = useState(false);
  const [archiveNotice, setArchiveNotice] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [departments, setDepartments] = useState<DeptOption[]>([]);
  const [allClassSummaries, setAllClassSummaries] = useState<ExistingClassSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState("");
  const [selectedGrade, setSelectedGrade] = useState("all");
  const [selectedDept, setSelectedDept] = useState("all");

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [bulkRombelCount, setBulkRombelCount] = useState<number>(1);
  const [bulkWalasByParallel, setBulkWalasByParallel] = useState<Record<number, string>>({});

  // View students modal
  const [viewStudentsClass, setViewStudentsClass] = useState<ClassItem | null>(null);
  const [classStudents, setClassStudents] = useState<EnrolledStudentInfo[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");

  // Form fields
  const [formData, setFormData] = useState({
    name: "",
    grade: "10",
    departmentId: "",
    parallelNumber: 1,
    homeroomTeacherId: "",
    maxCapacity: 36,
    academicYear: "2024/2025 - Genap",
  });

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<ClassItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleViewStudents(c: ClassItem) {
    setViewStudentsClass(c);
    setLoadingStudents(true);
    setStudentSearch("");
    try {
      const res = await fetch(`/api/admin/classes/${c._id}/students`);
      const json = await res.json();
      if (json.success) {
        setClassStudents(json.data);
      } else {
        setClassStudents([]);
      }
    } catch (err) {
      console.error("Gagal memuat siswa:", err);
      setClassStudents([]);
    } finally {
      setLoadingStudents(false);
    }
  }

  // Load classes, teachers, departments
  async function loadData() {
    setLoading(true);
    try {
      const [classRes, teacherRes, deptRes] = await Promise.all([
        fetch(`/api/admin/classes?grade=${selectedGrade}&departmentId=${selectedDept}&search=${encodeURIComponent(search)}`),
        fetch("/api/admin/teachers"),
        fetch("/api/admin/departments"),
      ]);

      const [classJson, teacherJson, deptJson] = await Promise.all([
        classRes.json(),
        teacherRes.json(),
        deptRes.json(),
      ]);

      if (classJson.success) {
        setClasses(classJson.data);
        if (Array.isArray(classJson.allClassSummaries)) {
          setAllClassSummaries(classJson.allClassSummaries);
        }
        if (Array.isArray(classJson.legacyCourseClasses)) {
          setLegacyCourseClasses(classJson.legacyCourseClasses);
        }
        if (Array.isArray(classJson.orphanedCourseClasses)) {
          setOrphanedCourseClasses(classJson.orphanedCourseClasses);
        }
        if (Array.isArray(classJson.archivedCourseClasses)) {
          setArchivedCourseClasses(classJson.archivedCourseClasses);
        }
      }
      if (teacherJson.success) setTeachers(teacherJson.data);
      if (deptJson.success) setDepartments(deptJson.data);
    } catch (err) {
      console.error("Gagal memuat data kelas:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGrade, selectedDept, search]);

  // Auto generate standard name: [Angka Romawi] [Jurusan] [Nomor Urut]
  function generateStandardName(grade: string, deptId: string, parallelNum: number) {
    const romanMap: Record<string, string> = { "10": "X", "11": "XI", "12": "XII" };
    const roman = romanMap[grade] || grade;
    const dept = departments.find((d) => d._id === deptId) || departments[0];
    const code = dept ? dept.code : "PPLG";
    return `${roman} ${code} ${parallelNum}`;
  }

  const selectedDeptObj = departments.find((d) => d._id === formData.departmentId) || null;
  const isValidBulkCount =
    Number.isInteger(bulkRombelCount) &&
    bulkRombelCount >= MIN_BULK_ROMBEL_COUNT &&
    bulkRombelCount <= MAX_BULK_ROMBEL_COUNT;

  const generatedBulkRombels =
    !editingClass && selectedDeptObj && isValidBulkCount
      ? generateNextRombels({
          grade: formData.grade,
          departmentId: selectedDeptObj._id,
          departmentCode: selectedDeptObj.code,
          count: bulkRombelCount,
          existingClasses: allClassSummaries,
        })
      : [];

  // Map teacherId -> active class summary across ALL active rombels globally
  const activeWalasByTeacherId = new Map<string, ExistingClassSummary>();
  for (const c of allClassSummaries) {
    if (c.isActive !== false && c.homeroomTeacherId) {
      activeWalasByTeacherId.set(String(c.homeroomTeacherId), c);
    }
  }

  function handleBulkCountChange(rawValue: string) {
    if (rawValue.trim() === "") {
      setBulkRombelCount(0);
      setBulkWalasByParallel({});
      return;
    }
    const parsed = Number(rawValue);
    const nextCount = Number.isFinite(parsed) ? Math.floor(parsed) : 0;
    setBulkRombelCount(nextCount);

    if (
      selectedDeptObj &&
      Number.isInteger(nextCount) &&
      nextCount >= MIN_BULK_ROMBEL_COUNT &&
      nextCount <= MAX_BULK_ROMBEL_COUNT
    ) {
      const nextSlots = generateNextRombels({
        grade: formData.grade,
        departmentId: selectedDeptObj._id,
        departmentCode: selectedDeptObj.code,
        count: nextCount,
        existingClasses: allClassSummaries,
      });
      const validParallels = new Set(nextSlots.map((s) => s.parallelNumber));
      setBulkWalasByParallel((prev) => {
        const pruned: Record<number, string> = {};
        for (const [key, val] of Object.entries(prev)) {
          const pNum = Number(key);
          if (validParallels.has(pNum) && val) {
            pruned[pNum] = val;
          }
        }
        return pruned;
      });
    } else {
      setBulkWalasByParallel({});
    }
  }

  function handleOpenCreateModal() {
    setEditingClass(null);
    const defaultDept = departments[0]?._id || "";
    setFormData({
      name: generateStandardName("10", defaultDept, 1),
      grade: "10",
      departmentId: defaultDept,
      parallelNumber: 1,
      homeroomTeacherId: "",
      maxCapacity: 36,
      academicYear: "2024/2025 - Genap",
    });
    setBulkRombelCount(1);
    setBulkWalasByParallel({});
    setFormError("");
    setIsModalOpen(true);
  }

  function handleOpenEditModal(c: ClassItem) {
    setEditingClass(c);
    const resolvedDeptId = c.departmentId?._id || departments[0]?._id || "";
    const resolvedParallel = c.parallelNumber || 1;
    setFormData({
      name: generateStandardName(c.grade, resolvedDeptId, resolvedParallel),
      grade: c.grade,
      departmentId: resolvedDeptId,
      parallelNumber: resolvedParallel,
      homeroomTeacherId: c.homeroomTeacherId?._id || "",
      maxCapacity: c.maxCapacity || 36,
      academicYear: c.academicYear || "2024/2025 - Genap",
    });
    setFormError("");
    setIsModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setFormError("");

    if (!formData.departmentId) {
      setFormError("Silakan pilih jurusan terlebih dahulu.");
      return;
    }

    const parsedCapacity = Number(formData.maxCapacity);
    if (
      !Number.isInteger(parsedCapacity) ||
      parsedCapacity < MIN_ROMBEL_CAPACITY ||
      parsedCapacity > MAX_ROMBEL_CAPACITY
    ) {
      setFormError(
        `Kapasitas maksimal siswa harus bilangan bulat antara ${MIN_ROMBEL_CAPACITY} hingga ${MAX_ROMBEL_CAPACITY}.`
      );
      return;
    }

    if (!editingClass) {
      if (!isValidBulkCount || generatedBulkRombels.length === 0) {
        setFormError(
          `Jumlah rombel harus bilangan bulat antara ${MIN_BULK_ROMBEL_COUNT} hingga ${MAX_BULK_ROMBEL_COUNT}.`
        );
        return;
      }

      const selectedTeachersInBatch = new Set<string>();
      for (const slot of generatedBulkRombels) {
        const tid = bulkWalasByParallel[slot.parallelNumber] || "";
        if (tid) {
          if (selectedTeachersInBatch.has(tid)) {
            setFormError("Satu guru tidak dapat dipilih untuk lebih dari satu rombel.");
            return;
          }
          selectedTeachersInBatch.add(tid);
        }
      }

      setSubmitting(true);
      try {
        const res = await fetch("/api/admin/classes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            grade: formData.grade,
            departmentId: formData.departmentId,
            academicYear: formData.academicYear,
            maxCapacity: parsedCapacity,
            rombels: generatedBulkRombels.map((slot) => ({
              parallelNumber: slot.parallelNumber,
              name: slot.name,
              homeroomTeacherId: bulkWalasByParallel[slot.parallelNumber] || null,
            })),
          }),
        });

        const json = await res.json();
        if (!json.success) {
          setFormError(json.message || "Gagal membuat rombel");
        } else {
          setIsModalOpen(false);
          setArchiveNotice({
            type: "success",
            message:
              json.message ||
              `${generatedBulkRombels.length} rombel berhasil dibuat.`,
          });
          loadData();
        }
      } catch (err: unknown) {
        setFormError(err instanceof Error ? err.message : "Terjadi kesalahan");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const generatedName = generateStandardName(
      formData.grade,
      formData.departmentId,
      formData.parallelNumber
    );

    setSubmitting(true);

    try {
      const url = `/api/admin/classes/${editingClass._id}`;
      const res = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          maxCapacity: parsedCapacity,
          name: generatedName,
        }),
      });

      const json = await res.json();
      if (!json.success) {
        setFormError(json.message || "Gagal menyimpan data kelas");
      } else {
        setIsModalOpen(false);
        loadData();
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/classes/${deleteTarget._id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!json.success) {
        alert(json.message || "Gagal menghapus kelas");
      } else {
        setDeleteTarget(null);
        loadData();
      }
    } catch {
      alert("Terjadi kesalahan sistem saat menghapus");
    } finally {
      setDeleting(false);
    }
  }

  async function handleAssignLegacyRombel(legacyId: string, legacyName: string) {
    const targetRombelId = selectedRombelForLegacy[legacyId];
    if (!targetRombelId) {
      alert("Silakan pilih Rombel tujuan terlebih dahulu.");
      return;
    }
    const targetRombel = classes.find((c) => c._id === targetRombelId);
    const confirmed = window.confirm(
      `Tetapkan Kelas Mapel "${legacyName}" ke Rombel ${targetRombel?.name || "Terpilih"}?\n\nPenting: Penetapan rombel ini bersifat satu kali (permanen) dan tidak dapat diubah kembali.`
    );
    if (!confirmed) return;

    try {
      setAssigningLegacyId(legacyId);
      const res = await fetch(`/api/guru/classes/${legacyId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classRombelId: targetRombelId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        alert(json.message || "Gagal menetapkan rombel");
      } else {
        await loadData();
      }
    } catch {
      alert("Terjadi kesalahan saat menetapkan rombel");
    } finally {
      setAssigningLegacyId(null);
    }
  }

  async function handleRestoreArchivedClass(item: ArchivedCourseClassItem) {
    setArchiveNotice(null);
    setRestoringArchivedId(item._id);
    try {
      const res = await fetch(`/api/guru/classes/${item._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setArchiveNotice({
          type: "error",
          message:
            json.message || "Gagal memulihkan Kelas Mapel dari arsip.",
        });
      } else {
        setArchiveNotice({
          type: "success",
          message:
            json.message ||
            `Kelas Mapel "${item.name}" (${item.subjectName}) berhasil dipulihkan ke Kelas Aktif.`,
        });
        await loadData();
      }
    } catch {
      setArchiveNotice({
        type: "error",
        message: "Terjadi kesalahan sistem saat memulihkan kelas dari arsip.",
      });
    } finally {
      setRestoringArchivedId(null);
    }
  }

  async function handleConfirmPermanentDeleteArchived() {
    if (!permanentDeleteTarget || permanentDeleting) return;
    setPermanentDeleting(true);
    setArchiveNotice(null);
    try {
      const res = await fetch(
        `/api/guru/classes/${permanentDeleteTarget._id}?permanent=true`,
        {
          method: "DELETE",
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setArchiveNotice({
          type: "error",
          message:
            json.message || "Gagal menghapus Kelas Mapel secara permanen.",
        });
      } else {
        const deletedName = permanentDeleteTarget.name;
        const deletedSub = permanentDeleteTarget.subjectName;
        setPermanentDeleteTarget(null);
        setArchiveNotice({
          type: "success",
          message:
            json.message ||
            `Kelas Mapel arsip "${deletedName}" (${deletedSub}) berhasil dihapus secara permanen.`,
        });
        await loadData();
      }
    } catch {
      setArchiveNotice({
        type: "error",
        message: "Terjadi kesalahan sistem saat menghapus permanen kelas arsip.",
      });
    } finally {
      setPermanentDeleting(false);
    }
  }

  // Calculate statistics
  const totalClasses = classes.length;
  const totalStudents = classes.reduce((sum, c) => sum + (c.studentCount || 0), 0);
  const totalHomeroom = classes.filter((c) => Boolean(c.homeroomTeacherId)).length;

  const filteredArchivedClasses = archivedCourseClasses.filter((ac) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase().trim();
    return (
      ac.name.toLowerCase().includes(q) ||
      ac.subjectName.toLowerCase().includes(q) ||
      ac.teacherName.toLowerCase().includes(q) ||
      ac.rombelName.toLowerCase().includes(q) ||
      ac.code.toLowerCase().includes(q)
    );
  });

  if (selectedArchivedCourseId) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <button
            type="button"
            onClick={() => {
              setSelectedArchivedCourseId(null);
              loadData();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
          >
            &larr; Kembali ke Daftar Kelas Arsip
          </button>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
            <Lock className="size-3" />
            Pratinjau Riwayat Kelas Arsip (Baca-Saja)
          </span>
        </div>

        <SharedClassDetail
          classId={selectedArchivedCourseId}
          mode="admin"
          role="admin"
          backHref="/admin/classes"
          backLabel="Kelas Arsip"
          onCourseDeleted={() => {
            setSelectedArchivedCourseId(null);
            loadData();
          }}
          onCourseRestored={() => {
            setSelectedArchivedCourseId(null);
            setActiveView("active");
            loadData();
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header matching Figma Learnix */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Manajemen Kelas</h1>
          <p className="text-sm text-slate-500">
            Kelola data kelas rombel aktif, wali kelas, kapasitas siswa, serta arsip Kelas Mapel.
          </p>
        </div>
        {activeView === "active" && (
          <Button
            onClick={handleOpenCreateModal}
            className="bg-blue-600 hover:bg-blue-700 text-white font-medium shadow-xs"
            leftIcon={<Plus className="size-4" />}
          >
            Tambah Kelas
          </Button>
        )}
      </div>

      {/* PART 3 Section 1: Two Clearly Distinguishable Views — Kelas Aktif & Kelas Arsip */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveView("active")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
            activeView === "active"
              ? "bg-blue-600 text-white shadow-xs"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <GraduationCap className="size-4" />
          <span>Kelas Aktif ({totalClasses})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView("archived")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
            activeView === "archived"
              ? "bg-slate-800 text-white shadow-xs"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Archive className="size-4" />
          <span>Kelas Arsip ({archivedCourseClasses.length})</span>
        </button>
      </div>

      {archiveNotice && (
        <div
          role="alert"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold shadow-xs ${
            archiveNotice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {archiveNotice.type === "success" ? (
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="size-4 shrink-0 text-rose-600" />
            )}
            <span>{archiveNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setArchiveNotice(null)}
            className="font-bold hover:underline"
          >
            Tutup
          </button>
        </div>
      )}

      {activeView === "archived" ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Cari kelas arsip berdasarkan nama kelas, mata pelajaran, guru, atau rombel..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-4 text-sm text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-hidden"
              />
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">
              <Lock className="size-3.5 text-slate-500" />
              Mode Arsip Baca-Saja
            </span>
          </div>

          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-slate-400 shadow-xs">
              <Spinner size="md" />
              <span className="ml-2 text-sm">Memuat daftar kelas arsip...</span>
            </div>
          ) : filteredArchivedClasses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-white p-12 text-center shadow-xs">
              <Archive className="mx-auto size-10 text-slate-300 mb-3" />
              <h3 className="text-base font-bold text-slate-800">
                Belum Ada Kelas Mapel di Arsip
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                Kelas Mapel yang telah diarsipkan beserta riwayat akademiknya (tugas, kuis, submisi,
                dan nilai siswa) akan ditampilkan di halaman ini.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredArchivedClasses.map((ac) => (
                <div
                  key={ac._id}
                  className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xs transition hover:border-slate-400 hover:shadow-md"
                >
                  <div>
                    <div className="bg-gradient-to-r from-slate-800 to-slate-700 p-4 text-white space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-white/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                          {ac.category} &bull; {ac.subjectCode}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/25 px-2.5 py-0.5 text-[10px] font-bold text-amber-100">
                          <Archive className="size-3" />
                          Arsip
                        </span>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-300 truncate">
                          Mapel: {ac.subjectName}
                        </p>
                        <h3 className="text-lg font-extrabold tracking-tight text-white truncate">
                          {ac.name}
                        </h3>
                      </div>
                    </div>

                    <div className="p-4 space-y-2.5 text-xs text-slate-600">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Guru Pengampu:</span>
                        <span
                          className={`font-bold truncate max-w-[180px] ${
                            ac.isOrphaned ? "text-rose-600" : "text-slate-800"
                          }`}
                        >
                          {ac.teacherName}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Rombel Terkait:</span>
                        <span className="font-bold text-slate-800">{ac.rombelName}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Siswa Terdaftar:</span>
                        <span className="font-bold text-slate-800">{ac.studentCount} Siswa</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Tugas &amp; Kuis:</span>
                        <span className="font-bold text-slate-800">
                          {ac.assignmentCount} Tugas &bull; {ac.quizCount} Kuis
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Tanggal Arsip:</span>
                        <span className="font-medium text-slate-700">
                          {ac.archivedAt
                            ? new Date(ac.archivedAt).toLocaleDateString("id-ID", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              })
                            : "-"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedArchivedCourseId(ac._id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 transition cursor-pointer"
                    >
                      <BookOpen className="size-3.5" />
                      <span>Buka Arsip</span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={restoringArchivedId === ac._id}
                        onClick={() => handleRestoreArchivedClass(ac)}
                        title="Pulihkan Kelas Mapel ke Daftar Aktif"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw
                          className={`size-3.5 ${
                            restoringArchivedId === ac._id ? "animate-spin" : ""
                          }`}
                        />
                        <span>
                          {restoringArchivedId === ac._id ? "Memulihkan..." : "Pulihkan"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPermanentDeleteTarget(ac)}
                        title="Hapus Permanen Kelas Arsip"
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                        <span>Hapus Permanen</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>

      {/* Stats Cards matching Image 1 Top */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex size-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <GraduationCap className="size-6" />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Total Kelas</div>
            <div className="text-2xl font-bold text-slate-800">{totalClasses}</div>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex size-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <Users className="size-6" />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Siswa Aktif</div>
            <div className="text-2xl font-bold text-slate-800">{totalStudents}</div>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex size-12 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
            <UserCheck className="size-6" />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Wali Kelas</div>
            <div className="text-2xl font-bold text-slate-800">{totalHomeroom}</div>
          </div>
        </div>
      </div>

      {/* TASK 2.C: Legacy Mapel Classes With Valid Assigned Teacher but Without Rombel */}
      {legacyCourseClasses.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-amber-950 flex items-center gap-2">
                <AlertCircle className="size-4 text-amber-600" />
                Kelas Mapel Tanpa Rombel (Legacy — Belum Ditetapkan)
              </h2>
              <p className="text-xs text-amber-800 mt-0.5">
                Ditemukan {legacyCourseClasses.length} Kelas Mapel dengan guru aktif yang dibuat sebelum aturan wajib Rombel. Pilih Rombel yang sesuai untuk penetapan satu kali (permanen).
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {legacyCourseClasses.map((lc) => (
              <div
                key={lc._id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-4 shadow-xs"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">{lc.name}</p>
                  <p className="text-xs text-slate-500">
                    Guru: <strong>{lc.teacherName}</strong> &bull; {lc.studentCount} Siswa Terdaftar
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={selectedRombelForLegacy[lc._id] || ""}
                    onChange={(e) =>
                      setSelectedRombelForLegacy((prev) => ({
                        ...prev,
                        [lc._id]: e.target.value,
                      }))
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-hidden"
                  >
                    <option value="">Pilih Rombel...</option>
                    {classes.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={assigningLegacyId === lc._id}
                    onClick={() => handleAssignLegacyRombel(lc._id, lc.name)}
                    className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 transition disabled:opacity-50 cursor-pointer"
                  >
                    {assigningLegacyId === lc._id ? "Menyimpan..." : "Tetapkan"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TASK 2.B: Orphaned Mapel Classes Without Assigned Teacher Preserved Due to Historical Academic Records */}
      {orphanedCourseClasses.filter((oc) => oc.isActive).length > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-rose-950 flex items-center gap-2">
                <AlertCircle className="size-4 text-rose-600" />
                Kelas Mapel Tanpa Guru Pengampu (Orphan — Perlu Tinjauan Admin)
              </h2>
              <p className="text-xs text-rose-800 mt-0.5">
                Kelas Mapel berikut tidak lagi memiliki Guru Pengampu aktif, namun tetap dipertahankan karena memiliki riwayat submisi, nilai, atau aktivitas akademik siswa.
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {orphanedCourseClasses
              .filter((oc) => oc.isActive)
              .map((oc) => (
                <div
                  key={oc._id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-200 bg-white p-4 shadow-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {oc.name}
                      </p>
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                        Guru Terhapus
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Rombel: <strong>{oc.rombelName}</strong> &bull;{" "}
                      {oc.studentCount} Siswa &bull;{" "}
                      <strong>{oc.submissionCount} Submisi</strong> (
                      {oc.gradedSubmissionCount} Nilai Tersimpan)
                    </p>
                  </div>
                  {oc.rombelId && (
                    <Link
                      href={`/admin/classes/${oc.rombelId}?courseId=${oc._id}`}
                      className="shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 transition"
                    >
                      Tinjau Riwayat
                    </Link>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama kelas atau guru..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-4 text-sm text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-hidden"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Grade filter */}
          <select
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-hidden"
          >
            <option value="all">Semua Tingkat</option>
            <option value="10">Kelas 10 (X)</option>
            <option value="11">Kelas 11 (XI)</option>
            <option value="12">Kelas 12 (XII)</option>
          </select>

          {/* Department filter */}
          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-hidden"
          >
            <option value="all">Semua Jurusan</option>
            {departments.map((d) => (
              <option key={d._id} value={d._id}>
                {d.code} - {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Classes Table matching Image 1 Top */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="py-3.5 px-6">Nama Kelas</th>
              <th className="py-3.5 px-6">Wali Kelas</th>
              <th className="py-3.5 px-6">Jumlah Siswa</th>
              <th className="py-3.5 px-6 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {loading ? (
              <tr>
                <td colSpan={4} className="py-12 text-center text-slate-400">
                  <Spinner size="md" />
                  <span className="ml-2">Memuat daftar kelas...</span>
                </td>
              </tr>
            ) : classes.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-12 text-center text-slate-500">
                  Tidak ada kelas yang sesuai dengan filter.
                </td>
              </tr>
            ) : (
              classes.map((c) => (
                <tr key={c._id} className="hover:bg-slate-50/80 transition">
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-3">
                      <div className="flex size-9 items-center justify-center rounded-lg bg-blue-100 text-xs font-bold text-blue-700">
                        {c.grade}
                      </div>
                      <div>
                        <Link
                          href={`/admin/classes/${c._id}`}
                          className="font-semibold text-slate-900 hover:text-blue-600 transition"
                        >
                          {c.name}
                        </Link>
                        <div className="text-xs text-slate-400">{c.departmentId?.name ?? "Umum"}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-4 px-6">
                    {c.homeroomTeacherId ? (
                      <div className="flex items-center gap-2.5">
                        <div className="flex size-8 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                          {c.homeroomTeacherId.name.charAt(0)}
                        </div>
                        <div>
                          <div className="font-medium text-slate-800">
                            {c.homeroomTeacherId.name}
                            {c.homeroomTeacherId.degree ? `, ${c.homeroomTeacherId.degree}` : ""}
                          </div>
                          {c.homeroomTeacherId.nip && (
                            <div className="text-[11px] text-slate-400">NIP. {c.homeroomTeacherId.nip}</div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs italic text-slate-400">Belum ada wali kelas</span>
                    )}
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-700">{c.studentCount}</span>
                      <span className="text-xs text-slate-400">/ {c.maxCapacity} Siswa</span>
                    </div>
                    {/* Capacity progress bar */}
                    <div className="mt-1 h-1.5 w-24 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          c.studentCount >= c.maxCapacity
                            ? "bg-amber-500"
                            : "bg-blue-500"
                        }`}
                        style={{ width: `${Math.min(100, (c.studentCount / c.maxCapacity) * 100)}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-4 px-6 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Link
                        href={`/admin/classes/${c._id}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600 transition"
                        title="Lihat Detail Kelas"
                      >
                        <Eye className="size-4" />
                      </Link>
                      <button
                        onClick={() => handleViewStudents(c)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600 transition"
                        title="Lihat Seluruh Siswa"
                      >
                        <Users className="size-4" />
                      </button>
                      <button
                        onClick={() => handleOpenEditModal(c)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 transition"
                        title="Edit Kelas"
                      >
                        <Edit2 className="size-4" />
                      </button>
                      <button
                        onClick={() => setDeleteTarget(c)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                        title="Hapus Kelas"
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

      {/* Modal Tambah / Edit Kelas */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <GraduationCap className="size-4" />
                </div>
                <h3 className="font-bold text-slate-900">
                  {editingClass ? "Edit Data Kelas" : "Tambah Kelas Baru"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
              {formError && (
                <div className="flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 border border-rose-200">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid gap-6 md:grid-cols-2">
                {/* Left Column: Form Fields */}
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="admin-class-grade"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Tingkat Kelas
                    </label>
                    <select
                      id="admin-class-grade"
                      name="grade"
                      value={formData.grade}
                      onChange={(e) => {
                        const newGrade = e.target.value;
                        setFormData((prev) => ({
                          ...prev,
                          grade: newGrade,
                          name: generateStandardName(newGrade, prev.departmentId, prev.parallelNumber),
                        }));
                        if (!editingClass) {
                          setBulkWalasByParallel({});
                        }
                      }}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                    >
                      <option value="10">Kelas 10 (X)</option>
                      <option value="11">Kelas 11 (XI)</option>
                      <option value="12">Kelas 12 (XII)</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-class-department"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Jurusan SMK
                    </label>
                    <select
                      id="admin-class-department"
                      name="departmentId"
                      value={formData.departmentId}
                      required
                      onChange={(e) => {
                        const newDeptId = e.target.value;
                        setFormData((prev) => ({
                          ...prev,
                          departmentId: newDeptId,
                          name: generateStandardName(prev.grade, newDeptId, prev.parallelNumber),
                        }));
                        if (!editingClass) {
                          setBulkWalasByParallel({});
                        }
                      }}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                    >
                      <option value="">Pilih Jurusan...</option>
                      {departments.map((d) => (
                        <option key={d._id} value={d._id}>
                          {d.code} - {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {editingClass ? (
                    <>
                      <div>
                        <label
                          htmlFor="admin-class-parallel"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Nomor Paralel (Rombel)
                        </label>
                        <input
                          id="admin-class-parallel"
                          name="parallelNumber"
                          type="number"
                          min={1}
                          max={20}
                          required
                          value={formData.parallelNumber}
                          onChange={(e) => {
                            const newNum = Math.max(1, Number(e.target.value) || 1);
                            setFormData((prev) => ({
                              ...prev,
                              parallelNumber: newNum,
                              name: generateStandardName(prev.grade, prev.departmentId, newNum),
                            }));
                          }}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="admin-class-walas"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Wali Kelas
                        </label>
                        <select
                          id="admin-class-walas"
                          name="homeroomTeacherId"
                          value={formData.homeroomTeacherId}
                          onChange={(e) => setFormData({ ...formData, homeroomTeacherId: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                        >
                          <option value="">-- Tidak Ada Wali Kelas --</option>
                          {teachers.map((t) => {
                            const assignedClass = activeWalasByTeacherId.get(t._id);
                            const isAssignedToOther = Boolean(
                              assignedClass && assignedClass._id !== editingClass._id
                            );

                            return (
                              <option key={t._id} value={t._id} disabled={isAssignedToOther}>
                                {t.name}{t.degree ? `, ${t.degree}` : ""}{t.kodeGuru ? ` (${t.kodeGuru})` : ""}{t.nip ? ` — NIP ${t.nip}` : ""}
                                {isAssignedToOther ? ` (Sudah Walas ${assignedClass?.name})` : ""}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </>
                  ) : (
                    <div>
                      <label
                        htmlFor="admin-class-bulk-count"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Jumlah Rombel
                      </label>
                      <input
                        id="admin-class-bulk-count"
                        name="rombelCount"
                        type="number"
                        min={MIN_BULK_ROMBEL_COUNT}
                        max={MAX_BULK_ROMBEL_COUNT}
                        required
                        value={bulkRombelCount || ""}
                        onChange={(e) => handleBulkCountChange(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                      />
                      <p className="mt-1 text-[11px] text-slate-500">
                        Masukkan jumlah rombel yang akan dibuat ({MIN_BULK_ROMBEL_COUNT}–{MAX_BULK_ROMBEL_COUNT}).
                      </p>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="admin-class-capacity"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Kapasitas Maksimal Siswa
                    </label>
                    <input
                      id="admin-class-capacity"
                      name="maxCapacity"
                      type="number"
                      min={MIN_ROMBEL_CAPACITY}
                      max={MAX_ROMBEL_CAPACITY}
                      required
                      value={formData.maxCapacity}
                      onChange={(e) => setFormData({ ...formData, maxCapacity: Number(e.target.value) })}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                    />
                    {!editingClass && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        Berlaku untuk masing-masing rombel yang dibuat.
                      </p>
                    )}
                  </div>
                </div>

                {/* Right Column: Auto-Generated Class Name Preview & Panduan */}
                <div className="space-y-4">
                  {editingClass ? (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                        Pratinjau Nama Kelas (Otomatis)
                      </p>
                      <div
                        aria-live="polite"
                        className="rounded-lg border border-blue-200 bg-white px-3.5 py-2.5 font-mono text-base font-extrabold text-blue-700"
                      >
                        {generateStandardName(
                          formData.grade,
                          formData.departmentId,
                          formData.parallelNumber
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Nama kelas dihasilkan otomatis berdasarkan Tingkat,
                        Jurusan, dan Rombel yang dipilih.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-3" aria-live="polite">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                          Pratinjau Rombel yang Akan Dibuat
                        </p>
                        {generatedBulkRombels.length > 0 ? (
                          <ul className="mt-2 space-y-1.5">
                            {generatedBulkRombels.map((slot) => (
                              <li
                                key={slot.parallelNumber}
                                className="flex items-center justify-between rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs"
                              >
                                <span className="font-mono font-bold text-blue-700">{slot.name}</span>
                                <span className="text-slate-500">Kapasitas {formData.maxCapacity || 36}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-2 text-xs text-rose-600">
                            Pilih jurusan dan masukkan jumlah rombel yang valid ({MIN_BULK_ROMBEL_COUNT}–{MAX_BULK_ROMBEL_COUNT}).
                          </p>
                        )}
                      </div>

                      {generatedBulkRombels.length > 0 && (
                        <div className="border-t border-blue-200/80 pt-2.5">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                            Penugasan Wali Kelas
                          </p>
                          <ul className="mt-1.5 space-y-1 text-xs text-slate-700">
                            {generatedBulkRombels.map((slot) => {
                              const assignedId = bulkWalasByParallel[slot.parallelNumber] || "";
                              const assignedTeacher = assignedId
                                ? teachers.find((t) => t._id === assignedId)
                                : null;
                              return (
                                <li key={slot.parallelNumber} className="flex items-center justify-between gap-2">
                                  <span className="font-mono font-semibold text-slate-800">{slot.name}</span>
                                  <span className={assignedTeacher ? "font-medium text-emerald-700 truncate" : "text-slate-400 italic"}>
                                    {assignedTeacher
                                      ? `${assignedTeacher.name}${assignedTeacher.degree ? `, ${assignedTeacher.degree}` : ""}`
                                      : "Tidak ditugaskan"}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="rounded-xl border border-blue-100 bg-blue-50/80 p-4 text-xs text-blue-900">
                    <div className="flex items-center gap-2 font-bold text-blue-800 mb-2">
                      <Lightbulb className="size-4 text-amber-500" />
                      <span>Panduan Penamaan Kelas</span>
                    </div>
                    <p className="leading-relaxed">
                      Format standar SMK diterapkan secara otomatis:
                      <br />
                      <strong className="font-semibold text-blue-950">[Angka Romawi] [Kode Jurusan] [Nomor Urut]</strong>
                    </p>
                    <div className="mt-3 rounded-md bg-white p-2.5 font-mono text-[11px] border border-blue-200 text-blue-800">
                      Contoh: X PPLG 1, X PPLG 2, XI TJKT 1, XII DKV 3
                    </div>
                  </div>
                </div>
              </div>

              {/* Dynamic Per-Rombel Wali Kelas Selectors for Bulk Creation */}
              {!editingClass && generatedBulkRombels.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Wali Kelas per Rombel (Opsional)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Satu guru hanya dapat menjadi Wali Kelas untuk satu rombel aktif secara global.
                      </p>
                    </div>
                    <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                      {generatedBulkRombels.length} Rombel
                    </span>
                  </div>

                  {teachers.every((t) => activeWalasByTeacherId.has(t._id)) && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Semua guru aktif saat ini sudah menjadi Wali Kelas di rombel lain. Rombel tetap dapat dibuat tanpa Wali Kelas.
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    {generatedBulkRombels.map((slot) => {
                      const currentTeacherId = bulkWalasByParallel[slot.parallelNumber] || "";
                      const selectedInOtherSlots = new Set(
                        Object.entries(bulkWalasByParallel)
                          .filter(
                            ([pKey, val]) =>
                              Number(pKey) !== slot.parallelNumber && Boolean(val)
                          )
                          .map(([, val]) => val)
                      );

                      const availableTeachers = teachers.filter((t) => {
                        if (t._id === currentTeacherId) return true;
                        if (activeWalasByTeacherId.has(t._id)) return false;
                        if (selectedInOtherSlots.has(t._id)) return false;
                        return true;
                      });

                      return (
                        <div key={slot.parallelNumber} className="rounded-lg border border-slate-200 bg-white p-3">
                          <label
                            htmlFor={`admin-bulk-walas-${slot.parallelNumber}`}
                            className="block text-xs font-bold text-slate-800 mb-1.5"
                          >
                            {slot.name}
                          </label>
                          <select
                            id={`admin-bulk-walas-${slot.parallelNumber}`}
                            value={currentTeacherId}
                            onChange={(e) => {
                              const newTeacherId = e.target.value;
                              setBulkWalasByParallel((prev) => {
                                const next = { ...prev };
                                if (newTeacherId) {
                                  next[slot.parallelNumber] = newTeacherId;
                                } else {
                                  delete next[slot.parallelNumber];
                                }
                                return next;
                              });
                            }}
                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                          >
                            <option value="">-- Tidak Ada Wali Kelas --</option>
                            {availableTeachers.map((t) => (
                              <option key={t._id} value={t._id}>
                                {t.name}{t.degree ? `, ${t.degree}` : ""}{t.kodeGuru ? ` (${t.kodeGuru})` : ""}{t.nip ? ` — NIP ${t.nip}` : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsModalOpen(false)}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-medium"
                >
                  {submitting ? "Menyimpan..." : editingClass ? "Perbarui Kelas" : "Simpan Kelas"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
              <Trash2 className="size-6" />
            </div>
            <h3 className="mt-4 font-bold text-slate-900">Hapus Kelas {deleteTarget.name}?</h3>
            <p className="mt-2 text-xs text-slate-500">
              Apakah Anda yakin ingin menghapus kelas ini? Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>
                Batal
              </Button>
              <Button
                onClick={handleDelete}
                disabled={deleting}
                className="bg-rose-600 hover:bg-rose-700 text-white font-medium"
              >
                {deleting ? "Menghapus..." : "Ya, Hapus Kelas"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* View Students Modal */}
      {viewStudentsClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-4xl rounded-2xl bg-white shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Users className="size-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    Daftar Siswa Kelas {viewStudentsClass.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {viewStudentsClass.departmentId?.name || "Umum"} • Wali Kelas:{" "}
                    {viewStudentsClass.homeroomTeacherId?.name || "Belum ada"} • Total: {classStudents.length} Siswa
                  </p>
                </div>
              </div>
              <button
                onClick={() => setViewStudentsClass(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="size-5" />
              </button>
            </div>

            {/* Filter / Search inside modal */}
            <div className="px-6 py-3 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari nama, NISN, atau email siswa..."
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <span className="text-xs text-slate-500">
                {classStudents.filter((st) => {
                  const q = studentSearch.toLowerCase();
                  return (
                    st.name.toLowerCase().includes(q) ||
                    (st.nisn && st.nisn.toLowerCase().includes(q)) ||
                    (st.email && st.email.toLowerCase().includes(q))
                  );
                }).length}{" "}
                siswa ditemukan
              </span>
            </div>

            {/* Student List Table */}
            <div className="flex-1 overflow-y-auto p-6">
              {loadingStudents ? (
                <div className="py-12 text-center text-slate-400 flex items-center justify-center gap-2">
                  <Spinner size="md" />
                  <span className="text-xs">Memuat daftar siswa...</span>
                </div>
              ) : classStudents.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs">
                  Belum ada siswa yang terdaftar di kelas ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 text-slate-400 font-bold uppercase text-[10px]">
                        <th className="pb-3 px-3 w-10">No</th>
                        <th className="pb-3 px-3">Nama Siswa</th>
                        <th className="pb-3 px-3">NIS / NISN</th>
                        <th className="pb-3 px-3">Email</th>
                        <th className="pb-3 px-3">Password Akun</th>
                        <th className="pb-3 px-3">Gender</th>
                        <th className="pb-3 px-3">Tempat / Tgl Lahir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {classStudents
                        .filter((st) => {
                          const q = studentSearch.toLowerCase();
                          return (
                            st.name.toLowerCase().includes(q) ||
                            (st.nis && st.nis.toLowerCase().includes(q)) ||
                            (st.nisn && st.nisn.toLowerCase().includes(q)) ||
                            (st.email && st.email.toLowerCase().includes(q))
                          );
                        })
                        .map((st, idx) => (
                          <tr key={st._id} className="hover:bg-slate-50 transition">
                            <td className="py-2.5 px-3 font-mono text-slate-400">{idx + 1}</td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2">
                                <div className="flex size-6 items-center justify-center rounded-full bg-blue-100 text-blue-700 font-bold text-[10px]">
                                  {st.name.charAt(0)}
                                </div>
                                <span className="font-semibold text-slate-800">{st.name}</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-600">{st.nis || st.nisn || "-"}</td>
                            <td className="py-2.5 px-3 text-slate-500">{st.email || "-"}</td>
                            <td className="py-2.5 px-3">
                              <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700 border border-slate-200">
                                {st.password || "password123"}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">{st.gender || "-"}</td>
                            <td className="py-2.5 px-3 text-slate-500">
                              {st.birthPlace ? `${st.birthPlace}, ` : ""}
                              {st.birthDate ? new Date(st.birthDate).toLocaleDateString("id-ID") : "-"}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="border-t border-slate-100 px-6 py-3 bg-slate-50 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Kapasitas: <strong className="text-slate-800">{viewStudentsClass.studentCount}</strong> / {viewStudentsClass.maxCapacity} Siswa
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setViewStudentsClass(null)}
              >
                Tutup
              </Button>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* Strong Confirmation Modal for Permanently Deleting an Archived Mapel Class (PART 3 Section 5) */}
      {permanentDeleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <Trash2 className="size-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Hapus Permanen Kelas Arsip?
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Apakah Anda yakin ingin menghapus secara permanen Kelas Mapel{" "}
                  <strong>{permanentDeleteTarget.name}</strong> ({permanentDeleteTarget.subjectName})?
                  Tindakan ini tidak dapat dipulihkan.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 text-xs text-rose-900 space-y-1.5">
              <p className="font-bold">Data Riwayat Akademik yang Akan Terhapus Permanen:</p>
              <ul className="space-y-1 text-[11px] text-rose-800">
                <li>
                  &bull; Mata Pelajaran: <strong>{permanentDeleteTarget.subjectName}</strong> (
                  {permanentDeleteTarget.subjectCode})
                </li>
                <li>
                  &bull; Guru Pengampu: <strong>{permanentDeleteTarget.teacherName}</strong>
                </li>
                <li>
                  &bull; Rombel: <strong>{permanentDeleteTarget.rombelName}</strong> (
                  {permanentDeleteTarget.studentCount} Siswa Terdaftar)
                </li>
                <li>
                  &bull; Konten: <strong>{permanentDeleteTarget.assignmentCount} Tugas</strong>,{" "}
                  <strong>{permanentDeleteTarget.quizCount} Kuis</strong>,{" "}
                  <strong>{permanentDeleteTarget.materialCount} Materi</strong>
                </li>
                <li>
                  &bull; Riwayat Submisi &amp; Nilai:{" "}
                  <strong>{permanentDeleteTarget.submissionCount} Submisi Siswa</strong> (
                  {permanentDeleteTarget.gradedSubmissionCount} Nilai Tersimpan)
                </li>
              </ul>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-3">
              <Button
                type="button"
                variant="outline"
                disabled={permanentDeleting}
                onClick={() => setPermanentDeleteTarget(null)}
              >
                Batal
              </Button>
              <Button
                type="button"
                disabled={permanentDeleting}
                onClick={handleConfirmPermanentDeleteArchived}
                className="bg-rose-600 hover:bg-rose-700 text-white font-semibold"
              >
                {permanentDeleting ? "Menghapus Permanen..." : "Ya, Hapus Permanen"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
