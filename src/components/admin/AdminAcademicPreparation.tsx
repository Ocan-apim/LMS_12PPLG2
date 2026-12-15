"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Copy,
  Edit2,
  GraduationCap,
  Inbox,
  Layers,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Badge, Button, Spinner } from "@/components/ui";
import { isSpecialSubjectCategory } from "@/lib/subject-classification";
import type { PromotionActionType } from "@/lib/academic-year-pure";

interface AcademicYearOption {
  _id: string;
  name: string;
  semester: "Ganjil" | "Genap";
  label: string;
  isActive: boolean;
  status: "Persiapan" | "Aktif" | "Arsip";
}

interface SummaryCard {
  key: string;
  label: string;
  status: string;
  detail: string;
}

interface DeptRef {
  _id: string;
  name: string;
  code: string;
}

interface RombelOption {
  _id: string;
  name: string;
  grade: string;
  departmentId: DeptRef | null;
  departmentName: string;
  parallelNumber: number;
}

interface TeacherOption {
  _id: string;
  name: string;
  nip: string;
  degree?: string | null;
  kodeGuru: string | null;
}

interface SubjectOption {
  _id: string;
  name: string;
  code: string;
  category: "Umum" | "Khusus Jurusan" | "Kejuruan";
  departmentId?: DeptRef | null;
}

interface TeacherFirstSubjectEntry {
  subjectId: string;
  subject: SubjectOption;
  rombels: Array<{
    _id: string;
    name: string;
    grade: string;
    departmentId?: DeptRef | null;
    assignmentId?: string;
    retainedFromSource?: boolean;
  }>;
}

interface TeacherFirstRow {
  _id: string;
  name: string;
  kodeGuru?: string | null;
  email: string;
  nip?: string | null;
  degree?: string | null;
  isActive: boolean;
  subjectAssignments: TeacherFirstSubjectEntry[];
  sourceAssignmentCount: number;
}

type RombelOwnershipMap = Record<
  string,
  { teacherId: string; teacherName: string; assignmentId: string }
>;

const MAX_SUBJECTS_PER_TEACHER = 2;

interface HomeroomRow {
  classId: string;
  className: string;
  grade: string;
  departmentName: string;
  previousTeacherName: string | null;
  targetTeacherId: string;
  targetTeacherName: string | null;
  status: "Ditugaskan" | "Belum Ditugaskan";
}

interface ContinuityRow {
  subjectId: string;
  classId: string;
  subjectName: string;
  className: string;
  sourceTeacherId: string | null;
  sourceTeacherName: string | null;
  targetTeacherId: string | null;
  targetTeacherName: string | null;
  status: "Dipertahankan" | "Diubah" | "Baru" | "Dihapus";
}

interface PromotionCandidate {
  studentId: string;
  name: string;
  nis: string;
  nisn: string;
  grade: "10" | "11" | "12";
  departmentId: string;
  classId: string;
  className: string;
  proposedAction: PromotionActionType;
  proposedTargetClassId: string;
  proposedTargetClassName: string | null;
  expectedTargetClassName: string | null;
  missingDestinationClass: boolean;
  alreadyProcessedInTarget: boolean;
  targetClassName: string | null;
}

interface PreparationPayload {
  academicYears: AcademicYearOption[];
  sourceYear: AcademicYearOption | null;
  targetYear: AcademicYearOption | null;
  dashboardSummary: SummaryCard[];
  rombels: RombelOption[];
  teachers: TeacherOption[];
  subjects: SubjectOption[];
  homeroomTable: HomeroomRow[];
  teacherAssignmentContinuity: ContinuityRow[];
  teacherFirstRows: TeacherFirstRow[];
  targetRombelOwnership: RombelOwnershipMap;
  promotionCandidates: PromotionCandidate[];
  sourceCourseClassesCount: number;
  targetCourseClassesCount: number;
}

type ActiveTab = "ringkasan" | "kenaikan" | "walas" | "mapel";

export function AdminAcademicPreparation({
  initialTab = "ringkasan",
}: {
  initialTab?: ActiveTab;
}) {
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab);
  const [data, setData] = useState<PreparationPayload | null>(null);
  const [sourceYearId, setSourceYearId] = useState("");
  const [targetYearId, setTargetYearId] = useState("");
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Wali Kelas draft state
  const [homeroomDraft, setHomeroomDraft] = useState<Record<string, string>>(
    {}
  );
  const [savingHomeroom, setSavingHomeroom] = useState(false);

  // Promotion draft state
  const [promotionDraft, setPromotionDraft] = useState<
    Record<
      string,
      {
        selected: boolean;
        action: PromotionActionType;
        targetClassId: string;
      }
    >
  >({});
  const [promoFilterClass, setPromoFilterClass] = useState("all");
  const [deactivateOnGraduation, setDeactivateOnGraduation] = useState(false);
  const [showPromoConfirmModal, setShowPromoConfirmModal] = useState(false);
  const [savingPromo, setSavingPromo] = useState(false);

  // Teacher Assignment (Teacher-First Modal) state
  const [mapelSearchQuery, setMapelSearchQuery] = useState("");
  const [mapelSubjectFilter, setMapelSubjectFilter] = useState("all");
  const [editingTeacher, setEditingTeacher] = useState<TeacherFirstRow | null>(
    null
  );
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [subjectRombelMap, setSubjectRombelMap] = useState<
    Record<string, string[]>
  >({});
  const [mapelSaveError, setMapelSaveError] = useState<string | null>(null);
  const [savingMapel, setSavingMapel] = useState(false);
  const [archivingCourses, setArchivingCourses] = useState(false);

  const hydrateDrafts = (payload: PreparationPayload) => {
    const hrMap: Record<string, string> = {};
    for (const row of payload.homeroomTable) {
      hrMap[row.classId] = row.targetTeacherId || "";
    }
    setHomeroomDraft(hrMap);

    const prMap: Record<
      string,
      { selected: boolean; action: PromotionActionType; targetClassId: string }
    > = {};
    for (const st of payload.promotionCandidates) {
      prMap[st.studentId] = {
        selected: !st.alreadyProcessedInTarget,
        action: st.proposedAction,
        targetClassId: st.proposedTargetClassId || "",
      };
    }
    setPromotionDraft(prMap);
  };

  const fetchPreparation = useCallback(
    async (srcId?: string, tgtId?: string) => {
      try {
        setLoading(true);
        const params = new URLSearchParams();
        if (srcId) params.set("sourceYearId", srcId);
        if (tgtId) params.set("targetYearId", tgtId);
        const q = params.toString() ? `?${params.toString()}` : "";
        const res = await fetch(`/api/admin/academic-preparation${q}`);
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(
            json.message || "Gagal memuat data persiapan tahun ajaran."
          );
        }
        const payload = json.data as PreparationPayload;
        setData(payload);
        if (payload.sourceYear?._id) setSourceYearId(payload.sourceYear._id);
        if (payload.targetYear?._id) setTargetYearId(payload.targetYear._id);
        hydrateDrafts(payload);
      } catch (err: unknown) {
        setFeedback({
          type: "error",
          text:
            err instanceof Error
              ? err.message
              : "Gagal memuat data persiapan tahun ajaran.",
        });
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/academic-preparation");
        const json = await res.json();
        if (cancelled) return;
        if (res.ok && json.success) {
          const payload = json.data as PreparationPayload;
          setData(payload);
          if (payload.sourceYear?._id) setSourceYearId(payload.sourceYear._id);
          if (payload.targetYear?._id) setTargetYearId(payload.targetYear._id);
          hydrateDrafts(payload);
        }
      } catch {
        if (!cancelled) {
          setFeedback({
            type: "error",
            text: "Gagal memuat data persiapan tahun ajaran.",
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const unassignedHomeroomCount = useMemo(() => {
    if (!data) return 0;
    return data.homeroomTable.filter((r) => !homeroomDraft[r.classId]).length;
  }, [data, homeroomDraft]);

  const assignedTeacherToClass = useMemo(() => {
    const map = new Map<string, { classId: string; className: string }>();
    if (!data) return map;
    for (const row of data.homeroomTable) {
      const tid = homeroomDraft[row.classId];
      if (tid) {
        map.set(tid, { classId: row.classId, className: row.className });
      }
    }
    return map;
  }, [data, homeroomDraft]);

  const filteredPromoCandidates = useMemo(() => {
    if (!data) return [];
    if (promoFilterClass === "all") return data.promotionCandidates;
    return data.promotionCandidates.filter(
      (c) => c.classId === promoFilterClass
    );
  }, [data, promoFilterClass]);

  const selectedPromoEntries = useMemo(() => {
    if (!data) return [];
    return data.promotionCandidates
      .filter((c) => promotionDraft[c.studentId]?.selected)
      .map((c) => {
        const d = promotionDraft[c.studentId];
        return {
          studentId: c.studentId,
          studentName: c.name,
          sourceClassName: c.className,
          sourceGrade: c.grade,
          action: d.action,
          targetClassId: d.action === "naik_kelas" ? c.proposedTargetClassId : "",
          targetClassName:
            d.action === "naik_kelas" ? c.proposedTargetClassName : null,
          expectedTargetClassName:
            d.action === "naik_kelas" ? c.expectedTargetClassName : null,
          missingDestinationClass:
            d.action === "naik_kelas" &&
            (c.missingDestinationClass || !c.proposedTargetClassId),
        };
      });
  }, [data, promotionDraft]);

  const missingDestinationErrors = useMemo(() => {
    return selectedPromoEntries.filter((e) => e.missingDestinationClass);
  }, [selectedPromoEntries]);

  async function handleSaveHomeroom() {
    if (!targetYearId || !data) return;
    setSavingHomeroom(true);
    setFeedback(null);
    try {
      const assignments = data.homeroomTable.map((row) => ({
        classId: row.classId,
        teacherId: homeroomDraft[row.classId] || null,
      }));
      const res = await fetch("/api/admin/academic-preparation/homeroom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academicYearId: targetYearId,
          assignments,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.message || "Gagal menyimpan penugasan Wali Kelas.",
        });
      } else {
        setFeedback({
          type: "success",
          text: json.message || "Penugasan Wali Kelas berhasil disimpan.",
        });
        await fetchPreparation(sourceYearId, targetYearId);
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Terjadi kesalahan jaringan saat menyimpan Wali Kelas.",
      });
    } finally {
      setSavingHomeroom(false);
    }
  }

  async function handleConfirmPromotion() {
    if (!sourceYearId || !targetYearId || selectedPromoEntries.length === 0) {
      return;
    }
    setSavingPromo(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/academic-preparation/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceYearId,
          targetYearId,
          deactivateAccountOnGraduation: deactivateOnGraduation,
          entries: selectedPromoEntries.map((e) => ({
            studentId: e.studentId,
            action: e.action,
            targetClassId:
              e.action === "lulus" || e.action === "pindah_keluar"
                ? undefined
                : e.targetClassId,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.message || "Gagal memproses kenaikan kelas.",
        });
      } else {
        setShowPromoConfirmModal(false);
        setFeedback({
          type: "success",
          text: json.message || "Kenaikan kelas & kelulusan berhasil diproses.",
        });
        await fetchPreparation(sourceYearId, targetYearId);
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Terjadi kesalahan sistem saat memproses kenaikan kelas.",
      });
    } finally {
      setSavingPromo(false);
    }
  }

  async function handleCopyTeacherAssignments() {
    if (!sourceYearId || !targetYearId) return;
    setSavingMapel(true);
    setFeedback(null);
    try {
      const res = await fetch(
        "/api/admin/academic-preparation/teacher-assignments",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "copy_from_source",
            sourceYearId,
            targetYearId,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.message || "Gagal menyalin penugasan guru mapel.",
        });
      } else {
        setFeedback({ type: "success", text: json.message });
        await fetchPreparation(sourceYearId, targetYearId);
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Terjadi kesalahan jaringan saat menyalin penugasan.",
      });
    } finally {
      setSavingMapel(false);
    }
  }

  function handleOpenAssignModal(teacher: TeacherFirstRow) {
    setEditingTeacher(teacher);
    const initialRombelMap: Record<string, string[]> = {};
    for (const sa of teacher.subjectAssignments || []) {
      initialRombelMap[sa.subjectId] = (sa.rombels || []).map((r) => r._id);
    }
    setSelectedSubjectIds(
      (teacher.subjectAssignments || []).map((sa) => sa.subjectId)
    );
    setSubjectRombelMap(initialRombelMap);
    setMapelSaveError(null);
  }

  function getEligibleRombelsForSubject(sub?: SubjectOption): RombelOption[] {
    if (!sub || !data) return [];
    if (!isSpecialSubjectCategory(sub.category)) return data.rombels;
    const subDeptId = sub.departmentId?._id ? String(sub.departmentId._id) : "";
    if (!subDeptId) return [];
    return data.rombels.filter(
      (r) => String(r.departmentId?._id || "") === subDeptId
    );
  }

  function handleToggleSubject(subjectId: string) {
    setMapelSaveError(null);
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
        setMapelSaveError(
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
    setMapelSaveError(null);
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

  async function handleSaveTeacherAssignments(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTeacher || !targetYearId) return;

    if (selectedSubjectIds.length > MAX_SUBJECTS_PER_TEACHER) {
      setMapelSaveError(
        `Guru hanya dapat ditugaskan maksimal ${MAX_SUBJECTS_PER_TEACHER} mata pelajaran berbeda.`
      );
      return;
    }

    setSavingMapel(true);
    setMapelSaveError(null);
    try {
      const subjectAssignmentsPayload = selectedSubjectIds.map((sid) => ({
        subjectId: sid,
        rombelIds: subjectRombelMap[sid] || [],
      }));

      const res = await fetch(
        "/api/admin/academic-preparation/teacher-assignments",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "sync_teacher",
            targetYearId,
            teacherId: editingTeacher._id,
            subjects: selectedSubjectIds,
            subjectAssignments: subjectAssignmentsPayload,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setMapelSaveError(json.message || "Gagal menyimpan penugasan guru");
      } else {
        setFeedback({
          type: "success",
          text:
            json.message ||
            `Penugasan mata pelajaran & rombel untuk ${editingTeacher.name} berhasil diperbarui.`,
        });
        setEditingTeacher(null);
        await fetchPreparation(sourceYearId, targetYearId);
      }
    } catch {
      setMapelSaveError("Terjadi kesalahan sistem saat menyimpan penugasan");
    } finally {
      setSavingMapel(false);
    }
  }

  async function handleClearTeacherAssignments(teacher: TeacherFirstRow) {
    if (!targetYearId) return;
    if (
      !confirm(
        `Hapus seluruh penugasan mata pelajaran dan rombel untuk ${teacher.name} pada ${data?.targetYear?.label || "tahun tujuan"}?\n\nCatatan: Penugasan tahun ajaran sebelumnya dan Kelas Mapel riwayat tetap terjaga.`
      )
    ) {
      return;
    }

    setSavingMapel(true);
    setFeedback(null);
    try {
      const res = await fetch(
        "/api/admin/academic-preparation/teacher-assignments",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "sync_teacher",
            targetYearId,
            teacherId: teacher._id,
            subjects: [],
            subjectAssignments: [],
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.message || "Gagal menghapus penugasan guru.",
        });
      } else {
        setFeedback({
          type: "success",
          text: `Seluruh penugasan mata pelajaran & rombel untuk ${teacher.name} pada ${data?.targetYear?.label || "tahun tujuan"} telah dihapus.`,
        });
        await fetchPreparation(sourceYearId, targetYearId);
      }
    } catch {
      setFeedback({ type: "error", text: "Terjadi kesalahan jaringan." });
    } finally {
      setSavingMapel(false);
    }
  }

  const filteredMapelTeachers = useMemo(() => {
    const list = data?.teacherFirstRows || [];
    return list.filter((t) => {
      if (mapelSubjectFilter !== "all") {
        const hasSubject = (t.subjectAssignments || []).some(
          (sa) => sa.subjectId === mapelSubjectFilter
        );
        if (!hasSubject) return false;
      }

      const q = mapelSearchQuery.toLowerCase().trim();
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
  }, [data?.teacherFirstRows, mapelSearchQuery, mapelSubjectFilter]);

  async function handleArchiveSourceCourses() {
    if (!sourceYearId || !data?.sourceYear) return;
    if (
      !confirm(
        `Arsipkan seluruh Kelas Mapel aktif pada ${data.sourceYear.label}? Materi, tugas, kuis, pengumpulan, dan nilai siswa tetap tersimpan dalam mode baca-saja.`
      )
    ) {
      return;
    }
    setArchivingCourses(true);
    setFeedback(null);
    try {
      const res = await fetch(
        "/api/admin/academic-preparation/archive-courses",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ academicYearId: sourceYearId }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          type: "error",
          text: json.message || "Gagal mengarsipkan Kelas Mapel.",
        });
      } else {
        setFeedback({ type: "success", text: json.message });
        await fetchPreparation(sourceYearId, targetYearId);
      }
    } catch {
      setFeedback({ type: "error", text: "Terjadi kesalahan jaringan." });
    } finally {
      setArchivingCourses(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Link href="/admin/academic-years" className="hover:text-blue-600">
              Tahun Ajaran
            </Link>
            <ChevronRight className="size-3 text-slate-400" />
            <span className="text-blue-600 font-bold">
              Persiapan Tahun Ajaran
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Persiapan Tahun Ajaran &amp; Kenaikan Kelas
          </h1>
          <p className="text-sm text-slate-500">
            Kelola transisi tahun ajaran, kenaikan kelas, kelulusan, penugasan Wali Kelas, dan kontinuitas Guru Mapel secara bertahap tanpa mengubah riwayat tahun sebelumnya.
          </p>
        </div>
      </div>

      {/* Period Selector */}
      {data && (
        <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Tahun Ajaran Asal
            </label>
            <select
              value={sourceYearId}
              onChange={(e) => {
                const next = e.target.value;
                setSourceYearId(next);
                fetchPreparation(next, targetYearId);
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              {data.academicYears.map((y) => (
                <option key={y._id} value={y._id}>
                  {y.label} ({y.status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Tahun Ajaran Tujuan
            </label>
            <select
              value={targetYearId}
              onChange={(e) => {
                const next = e.target.value;
                setTargetYearId(next);
                fetchPreparation(sourceYearId, next);
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              {data.academicYears.map((y) => (
                <option key={y._id} value={y._id}>
                  {y.label} ({y.status})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="size-4 shrink-0" />
          ) : (
            <AlertCircle className="size-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: "ringkasan" as const, label: "Ringkasan & Rombel", icon: Layers },
          {
            id: "kenaikan" as const,
            label: "Kenaikan Kelas & Kelulusan",
            icon: GraduationCap,
          },
          { id: "walas" as const, label: "Penugasan Wali Kelas", icon: ShieldCheck },
          { id: "mapel" as const, label: "Penugasan Guru Mapel", icon: BookOpen },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                active
                  ? "bg-blue-600 text-white shadow-xs"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon className="size-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex min-h-[260px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <Spinner size="lg" />
        </div>
      ) : !data ? null : (
        <>
          {/* TAB 1: RINGKASAN & ROMBEL */}
          {activeTab === "ringkasan" && (
            <div className="space-y-6">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="border-b border-slate-100 px-5 py-3.5">
                  <h2 className="text-sm font-bold text-slate-900">
                    Status Persiapan Tahun Ajaran ({data.targetYear?.label || "-"})
                  </h2>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Bagian Persiapan</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Rincian</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.dashboardSummary.map((row) => (
                      <tr key={row.key}>
                        <td className="px-5 py-3.5 font-bold text-slate-800">
                          {row.label}
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge
                            variant={
                              row.status === "Selesai" || row.status === "Aktif"
                                ? "green"
                                : row.status === "Sebagian"
                                  ? "orange"
                                  : "gray"
                            }
                          >
                            {row.status}
                          </Badge>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          {row.detail}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Arsip Kelas Mapel Tahun Asal */}
              <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Arsip Kelas Mapel Tahun Ajaran Asal ({data.sourceYear?.label})
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Saat ini terdapat <strong>{data.sourceCourseClassesCount}</strong> Kelas Mapel aktif pada tahun asal. Pengarsipan menjaga seluruh materi, tugas, kuis, pengumpulan, dan nilai tetap dapat diakses dalam mode baca-saja tanpa tercampur dengan tahun ajaran baru.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    href="/admin/classes"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Kelola Struktur Rombel
                  </Link>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={
                      archivingCourses || data.sourceCourseClassesCount === 0
                    }
                    onClick={handleArchiveSourceCourses}
                    leftIcon={<Archive className="size-4" />}
                  >
                    {archivingCourses
                      ? "Mengarsipkan..."
                      : "Arsipkan Kelas Mapel Asal"}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: KENAIKAN KELAS & KELULUSAN */}
          {activeTab === "kenaikan" && (
            <div className="space-y-4">
              {sourceYearId === targetYearId && (
                <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>
                    Tahun Ajaran Asal dan Tujuan saat ini sama. Pilih Tahun Ajaran Tujuan yang berbeda untuk memproses kenaikan kelas.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={promoFilterClass}
                    onChange={(e) => setPromoFilterClass(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
                  >
                    <option value="all">Semua Rombel Asal</option>
                    {data.rombels.map((r) => (
                      <option key={r._id} value={r._id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deactivateOnGraduation}
                      onChange={(e) =>
                        setDeactivateOnGraduation(e.target.checked)
                      }
                      className="rounded border-slate-300"
                    />
                    <span>
                      Nonaktifkan akun login siswa saat Lulus / Pindah Keluar
                    </span>
                  </label>
                </div>

                <Button
                  type="button"
                  disabled={
                    sourceYearId === targetYearId ||
                    selectedPromoEntries.length === 0 ||
                    missingDestinationErrors.length > 0
                  }
                  onClick={() => setShowPromoConfirmModal(true)}
                  leftIcon={<ArrowRight className="size-4" />}
                >
                  Pratinjau &amp; Konfirmasi ({selectedPromoEntries.length})
                </Button>
              </div>

              {missingDestinationErrors.length > 0 && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-600" />
                  <div>
                    <p>
                      Terdapat {missingDestinationErrors.length} siswa terpilih yang kelas tujuannya belum tersedia pada struktur rombel:
                    </p>
                    <ul className="mt-1 list-disc pl-4 font-normal">
                      {missingDestinationErrors.slice(0, 5).map((err) => (
                        <li key={err.studentId}>
                          <strong>{err.studentName}</strong> ({err.sourceClassName}) &rarr; kelas tujuan yang diharapkan:{" "}
                          <strong>{err.expectedTargetClassName || "tidak ditemukan"}</strong>
                        </li>
                      ))}
                      {missingDestinationErrors.length > 5 && (
                        <li>...dan {missingDestinationErrors.length - 5} siswa lainnya.</li>
                      )}
                    </ul>
                    <p className="mt-1 font-normal">
                      Buat terlebih dahulu struktur rombel tujuan di menu Manajemen Kelas sebelum memproses kenaikan kelas.
                    </p>
                  </div>
                </div>
              )}

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                {filteredPromoCandidates.length === 0 ? (
                  <div className="p-12 text-center text-xs text-slate-500">
                    <Users className="mx-auto mb-2 size-8 text-slate-300" />
                    <p className="font-semibold">
                      Tidak ada siswa ditemukan pada Tahun Ajaran Asal.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Pilih</th>
                          <th className="px-4 py-3">Nama Siswa</th>
                          <th className="px-4 py-3">Kelas Asal</th>
                          <th className="px-4 py-3">Keputusan</th>
                          <th className="px-4 py-3">Kelas Tujuan</th>
                          <th className="px-4 py-3">Status Tujuan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredPromoCandidates.map((st) => {
                          const draft = promotionDraft[st.studentId] || {
                            selected: false,
                            action: st.proposedAction,
                            targetClassId: st.proposedTargetClassId,
                          };
                          return (
                            <tr key={st.studentId}>
                              <td className="px-4 py-3">
                                <input
                                  type="checkbox"
                                  checked={draft.selected}
                                  onChange={(e) =>
                                    setPromotionDraft((prev) => ({
                                      ...prev,
                                      [st.studentId]: {
                                        ...draft,
                                        selected: e.target.checked,
                                      },
                                    }))
                                  }
                                />
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-bold text-slate-900">
                                  {st.name}
                                </p>
                                <p className="text-[11px] text-slate-400">
                                  NIS: {st.nis} • NISN: {st.nisn}
                                </p>
                              </td>
                              <td className="px-4 py-3 font-semibold text-slate-700">
                                {st.className}
                              </td>
                              <td className="px-4 py-3">
                                <select
                                  value={draft.action}
                                  onChange={(e) => {
                                    const nextAction = e.target
                                      .value as PromotionActionType;
                                    setPromotionDraft((prev) => ({
                                      ...prev,
                                      [st.studentId]: {
                                        ...draft,
                                        action: nextAction,
                                        targetClassId:
                                          nextAction === "naik_kelas"
                                            ? st.proposedTargetClassId
                                            : "",
                                      },
                                    }));
                                  }}
                                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                                >
                                  {st.grade !== "12" && (
                                    <option value="naik_kelas">
                                      Naik Kelas
                                    </option>
                                  )}
                                  {st.grade === "12" && (
                                    <option value="lulus">Lulus</option>
                                  )}
                                  <option value="pindah_keluar">
                                    Pindah Keluar
                                  </option>
                                </select>
                              </td>
                              <td className="px-4 py-3">
                                {draft.action === "lulus" ||
                                draft.action === "pindah_keluar" ? (
                                  <span className="text-slate-400 font-semibold">
                                    —
                                  </span>
                                ) : st.proposedTargetClassName ? (
                                  <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-blue-700">
                                    {st.proposedTargetClassName}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700">
                                    <AlertCircle className="size-3.5 shrink-0" />
                                    Kelas tujuan &ldquo;
                                    {st.expectedTargetClassName || "berikutnya"}
                                    &rdquo; belum tersedia
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                {st.alreadyProcessedInTarget ? (
                                  <Badge variant="green">
                                    {st.targetClassName || "Sudah Diproses"}
                                  </Badge>
                                ) : (
                                  <Badge variant="gray">Belum Diproses</Badge>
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
          )}

          {/* TAB 3: PENUGASAN WALI KELAS */}
          {activeTab === "walas" && (
            <div className="space-y-4">
              {unassignedHomeroomCount > 0 && (
                <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>
                    Masih terdapat {unassignedHomeroomCount} rombel yang belum memiliki Wali Kelas pada {data.targetYear?.label}. Anda dapat menyimpan penugasan sebagian dan melengkapinya nanti.
                  </span>
                </div>
              )}

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Penugasan Wali Kelas — {data.targetYear?.label}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Seluruh akun Guru aktif dapat dipilih sebagai Wali Kelas. Satu guru hanya dapat memegang satu rombel per tahun ajaran.
                    </p>
                  </div>
                  <Button
                    type="button"
                    disabled={savingHomeroom}
                    onClick={handleSaveHomeroom}
                    leftIcon={<Save className="size-4" />}
                  >
                    {savingHomeroom ? "Menyimpan..." : "Simpan Penugasan"}
                  </Button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Rombel</th>
                        <th className="px-5 py-3">
                          Wali Kelas Sebelumnya ({data.sourceYear?.label})
                        </th>
                        <th className="px-5 py-3">
                          Wali Kelas Baru ({data.targetYear?.label})
                        </th>
                        <th className="px-5 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.homeroomTable.map((row) => {
                        const selectedTeacher =
                          homeroomDraft[row.classId] || "";
                        return (
                          <tr key={row.classId}>
                            <td className="px-5 py-3.5 font-bold text-slate-900">
                              {row.className}
                            </td>
                            <td className="px-5 py-3.5 text-slate-500">
                              {row.previousTeacherName || "—"}
                            </td>
                            <td className="px-5 py-3.5">
                              <select
                                value={selectedTeacher}
                                onChange={(e) =>
                                  setHomeroomDraft((prev) => ({
                                    ...prev,
                                    [row.classId]: e.target.value,
                                  }))
                                }
                                className="w-full max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
                              >
                                <option value="">-- Belum Ditugaskan --</option>
                                {data.teachers.map((t) => {
                                  const assignedElsewhere =
                                    assignedTeacherToClass.get(t._id);
                                  const isTakenByOtherRombel =
                                    Boolean(assignedElsewhere) &&
                                    assignedElsewhere!.classId !== row.classId;
                                  return (
                                    <option
                                      key={t._id}
                                      value={t._id}
                                      disabled={isTakenByOtherRombel}
                                      title={
                                        isTakenByOtherRombel
                                          ? "Guru ini sudah ditugaskan sebagai Wali Kelas pada rombel lain di Tahun Ajaran ini."
                                          : undefined
                                      }
                                    >
                                      {t.name} ({t.nip})
                                      {isTakenByOtherRombel
                                        ? ` — Sudah ditugaskan di ${assignedElsewhere!.className}`
                                        : ""}
                                    </option>
                                  );
                                })}
                              </select>
                              {assignedTeacherToClass.size > 0 && (
                                <p className="mt-1 text-[10px] text-slate-400">
                                  Guru yang dinonaktifkan sudah ditugaskan sebagai Wali Kelas pada rombel lain di Tahun Ajaran ini.
                                </p>
                              )}
                            </td>
                            <td className="px-5 py-3.5">
                              {selectedTeacher ? (
                                <Badge variant="green">Ditugaskan</Badge>
                              ) : (
                                <Badge variant="orange">Belum Ditugaskan</Badge>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PENUGASAN GURU MAPEL (ADMIN — TEACHER-FIRST) */}
          {activeTab === "mapel" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Penugasan Mapel &amp; Rombel Guru — {data.targetYear?.label}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Dikelola oleh Admin dengan alur berbasis Guru (maksimal{" "}
                    {MAX_SUBJECTS_PER_TEACHER} mata pelajaran per guru). Salin penugasan tahun sebelumnya sebagai konfigurasi awal, lalu ubah, tambah, atau hapus sesuai kebutuhan {data.targetYear?.label}.
                  </p>
                </div>
                <Button
                  type="button"
                  disabled={savingMapel || sourceYearId === targetYearId}
                  onClick={handleCopyTeacherAssignments}
                  leftIcon={<Copy className="size-4" />}
                >
                  Salin Penugasan Tahun Asal
                </Button>
              </div>

              {/* Teacher-first Table Card (Replicating Admin Penugasan Mapel) */}
              <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-200/90 flex flex-col md:flex-row md:items-center md:justify-between gap-3.5">
                  <div className="relative flex-1 max-w-md">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={mapelSearchQuery}
                      onChange={(e) => setMapelSearchQuery(e.target.value)}
                      placeholder="Cari nama guru, kode guru, NIP, mapel, atau rombel..."
                      className="h-9.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-xs text-slate-800 placeholder-slate-400 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      value={mapelSubjectFilter}
                      onChange={(e) => setMapelSubjectFilter(e.target.value)}
                      className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-blue-500"
                    >
                      <option value="all">Semua Mata Pelajaran</option>
                      {data.subjects.map((sub) => (
                        <option key={sub._id} value={sub._id}>
                          {sub.name} ({sub.code})
                        </option>
                      ))}
                    </select>

                    {(mapelSearchQuery || mapelSubjectFilter !== "all") && (
                      <button
                        type="button"
                        onClick={() => {
                          setMapelSearchQuery("");
                          setMapelSubjectFilter("all");
                        }}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-3.5 px-6">Guru Pengajar</th>
                        <th className="py-3.5 px-6">
                          Penugasan Mapel &amp; Rombel ({data.targetYear?.label})
                        </th>
                        <th className="py-3.5 px-6">Kuota Mapel</th>
                        <th className="py-3.5 px-6 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredMapelTeachers.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-6 py-16 text-center">
                            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-400 mb-3">
                              <Inbox className="size-6" />
                            </div>
                            <h3 className="text-sm font-bold text-slate-800">
                              Tidak ada data guru yang cocok
                            </h3>
                            <p className="mt-1 text-xs text-slate-500">
                              Coba sesuaikan kata kunci pencarian atau filter mata pelajaran.
                            </p>
                          </td>
                        </tr>
                      ) : (
                        filteredMapelTeachers.map((t) => {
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
                                      {t.nip && t.nip !== "-"
                                        ? `NIP. ${t.nip}`
                                        : t.email}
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
                                      Belum ada penugasan mapel pada{" "}
                                      {data.targetYear?.label}
                                      {t.sourceAssignmentCount > 0
                                        ? ` (${t.sourceAssignmentCount} penugasan di tahun asal)`
                                        : ""}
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
                                    disabled={savingMapel}
                                    onClick={() => handleOpenAssignModal(t)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition disabled:opacity-50"
                                    title="Atur Penugasan Mapel & Rombel"
                                  >
                                    <Edit2 className="size-3.5" />
                                    <span>Atur Penugasan</span>
                                  </button>
                                  {subCount > 0 && (
                                    <button
                                      type="button"
                                      disabled={savingMapel}
                                      onClick={() =>
                                        handleClearTeacherAssignments(t)
                                      }
                                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition disabled:opacity-50"
                                      title="Hapus Penugasan Tahun Tujuan"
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
            </div>
          )}
        </>
      )}

      {/* Confirmation Modal for Kenaikan Kelas & Kelulusan */}
      {showPromoConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Konfirmasi Kenaikan Kelas &amp; Kelulusan
            </h3>
            <p className="text-xs text-slate-600">
              Anda akan memproses <strong>{selectedPromoEntries.length} siswa</strong> dari{" "}
              <strong>{data?.sourceYear?.label}</strong> ke{" "}
              <strong>{data?.targetYear?.label}</strong>. Riwayat penempatan, nilai, dan Kelas Mapel tahun sebelumnya tetap tersimpan.
            </p>
            <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
              {selectedPromoEntries.map((e) => (
                <div
                  key={e.studentId}
                  className="flex items-center justify-between px-3 py-2"
                >
                  <span className="font-semibold text-slate-800">
                    {e.studentName} ({e.sourceClassName})
                  </span>
                  <span className="text-slate-600 font-bold">
                    {e.action === "naik_kelas"
                      ? `Naik Kelas → ${e.targetClassName || "-"}`
                      : e.action === "lulus"
                        ? "Lulus"
                        : "Pindah Keluar"}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowPromoConfirmModal(false)}
              >
                Batal
              </Button>
              <Button
                type="button"
                disabled={savingPromo}
                onClick={handleConfirmPromotion}
              >
                {savingPromo ? "Memproses..." : "Ya, Proses Sekarang"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Teacher-First Penugasan Mapel & Rombel Modal (Replicating Admin Penugasan Mapel) */}
      {editingTeacher && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Penugasan Mapel &amp; Rombel — {editingTeacher.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Tahun Ajaran Tujuan:{" "}
                  <strong>{data.targetYear?.label}</strong>. Pilih maksimal{" "}
                  {MAX_SUBJECTS_PER_TEACHER} mata pelajaran yang diampu, lalu
                  tentukan rombel untuk setiap mata pelajaran.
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

            {mapelSaveError && (
              <div className="mt-4 flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                <AlertCircle className="size-4 shrink-0" />
                <span>{mapelSaveError}</span>
              </div>
            )}

            <form
              onSubmit={handleSaveTeacherAssignments}
              className="mt-4 space-y-5"
            >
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
                  {data.subjects.length === 0 ? (
                    <p className="text-xs text-slate-400 col-span-2 text-center py-4">
                      Belum ada data mata pelajaran.
                    </p>
                  ) : (
                    data.subjects.map((sub) => {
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
                    const sub = data.subjects.find((s) => s._id === sid);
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
                            Tidak ada rombel aktif yang sesuai untuk mata pelajaran ini.
                          </p>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
                            {eligibleRombels.map((r) => {
                              const isRombelChecked =
                                selectedRombelIds.includes(r._id);
                              const owner = (data.targetRombelOwnership || {})[
                                `${sid}__${r._id}`
                              ];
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
                  disabled={savingMapel}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={savingMapel}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  {savingMapel ? "Menyimpan..." : "Simpan Penugasan"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
