"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AttachmentMediaPreview } from "@/components/media/AttachmentMediaPreview";
import {
  ChevronLeft,
  Calendar,
  Clock,
  BookOpen,
  FileText,
  FileArchive,
  PlaySquare,
  Download,
  AlertCircle,
  Loader2,
  RefreshCw,
  MessageSquare,
  GraduationCap,
  ShieldAlert,
  HelpCircle,
  Send,
  ExternalLink,
  CornerDownRight,
  Trash2,
  CheckCircle2,
  Reply,
} from "lucide-react";
import { validateComment } from "@/lib/profanity-filter";

interface StudentInfo {
  _id: string;
  name: string;
  nisn: string;
  email: string;
  gender: string;
}

interface SiblingClass {
  _id: string;
  name: string;
  code: string;
  subjectName: string;
  teacherName: string;
}

interface AssignmentItem {
  _id: string;
  title: string;
  description?: string;
  type: "tugas";
  dueDate?: string;
  maxScore: number;
  submissionStatus: "assigned" | "turned_in" | "late" | "graded";
  score?: number | null;
  submittedAt?: string | null;
  createdAt?: string;
}

interface QuizItem {
  _id: string;
  title: string;
  description?: string;
  type: "kuis";
  dueDate?: string;
  maxScore: number;
  totalQuestions: number;
  durationSeconds: number;
  submissionStatus: "assigned" | "turned_in" | "late" | "graded";
  score?: number | null;
  submittedAt?: string | null;
  createdAt?: string;
}

interface PostCommentItem {
  _id?: string;
  userId: string;
  userName: string;
  userRole?: string;
  message: string;
  parentId?: string | null;
  isDeleted?: boolean;
  createdAt: string;
}

interface PostItem {
  _id: string;
  type: "announcement" | "assignment" | "quiz";
  title: string;
  content?: string;
  teacherId?: {
    name: string;
    degree?: string;
  };
  comments?: PostCommentItem[];
  createdAt: string;
}

interface FileItem {
  name: string;
  url: string;
  type?: string;
  size?: string;
  uploadedAt?: string;
}

interface ClassDetailData {
  _id: string;
  name: string;
  code: string;
  bannerColor: string;
  academicYear: string;
  teacher?: {
    name: string;
    email?: string;
    degree?: string;
  };
  subject?: {
    name: string;
    category?: string;
  };
  rombel?: {
    _id: string;
    name: string;
    grade?: string;
  };
  students: StudentInfo[];
  studentCount: number;
  assignments: AssignmentItem[];
  quizzes: QuizItem[];
  posts: PostItem[];
  materials: Array<{
    _id: string;
    title: string;
    description?: string;
    attachments?: FileItem[];
  }>;
  sharedFiles: FileItem[];
  siblingClasses?: SiblingClass[];
  isArchived?: boolean;
  archivedAt?: string | null;
  isReadOnly?: boolean;
  currentUserRole?: string;
  currentUserId?: string;
  noCourseClass?: boolean;
}

interface SharedClassDetailProps {
  classId: string;
  mode?: "student" | "readonly" | "admin";
  role?: "siswa" | "admin" | "kurikulum" | "kepsek" | "guru";
  backHref?: string;
  backLabel?: string;
  onCourseChange?: (courseId: string) => void;
  onCourseDeleted?: () => void;
  onCourseRestored?: () => void;
}

export function SharedClassDetail({
  classId,
  mode = "student",
  role,
  backHref,
  backLabel,
  onCourseChange,
  onCourseDeleted,
  onCourseRestored,
}: SharedClassDetailProps) {
  const router = useRouter();
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [course, setCourse] = useState<ClassDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Admin Content & Classroom Archive / Restore / Deletion states
  const [deleteClassModalOpen, setDeleteClassModalOpen] = useState(false);
  const [deletingClass, setDeletingClass] = useState(false);
  const [archivingClass, setArchivingClass] = useState(false);
  const [restoringClass, setRestoringClass] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [deleteItemTarget, setDeleteItemTarget] = useState<{
    type: "assignment" | "quiz" | "material";
    id: string;
    title: string;
  } | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);

  const fetchClassDetail = async (targetCourseId?: string) => {
    try {
      setLoading(true);
      setErrorStatus(null);
      setErrorMessage(null);

      const endpoint = targetCourseId
        ? `/api/siswa/courses/${classId}?courseClassId=${targetCourseId}`
        : `/api/siswa/courses/${classId}`;

      const res = await fetch(endpoint);
      const json = await res.json();

      if (!res.ok || !json.success) {
        setErrorStatus(res.status);
        throw new Error(json.message || "Gagal memuat detail kelas");
      }
      setCourse(json.data);
      if (json.data._id) {
        setActiveCourseId(json.data._id);
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Terjadi kesalahan koneksi.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchClassDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId]);

  const handleSelectSibling = (courseId: string) => {
    setActiveCourseId(courseId);
    fetchClassDetail(courseId);
    if (onCourseChange) {
      onCourseChange(courseId);
    }
  };

  const userRole = role || course?.currentUserRole || "siswa";
  const isArchivedClass = Boolean(course?.isArchived);
  // TASK 6 & PART 3.3: Mode Pratinjau Staf (Baca-Saja) applies to Kurikulum & Kepsek, and archived classrooms are read-only for all roles
  const isReadOnly =
    mode === "readonly" || ["kurikulum", "kepsek"].includes(userRole) || isArchivedClass;
  const isAdmin = userRole === "admin";

  // Determine back navigation based on role/props
  const defaultBackHref =
    backHref ||
    (userRole === "admin"
      ? "/admin/classes"
      : userRole === "kurikulum"
      ? "/kurikulum/grades/classes"
      : userRole === "kepsek"
      ? "/kepsek/classes"
      : "/siswa/courses");

  const defaultBackLabel =
    backLabel ||
    (userRole === "admin"
      ? "Manajemen Kelas"
      : userRole === "kurikulum"
      ? "Data Kelas"
      : userRole === "kepsek"
      ? "Monitor Guru"
      : "Mata Pelajaran");

  const handleArchiveMapelClass = async () => {
    if (!course || archivingClass) return;
    setArchivingClass(true);
    setActionFeedback(null);
    try {
      const res = await fetch(`/api/guru/classes/${course._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "archive" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setActionFeedback({
          type: "error",
          message: json.message || "Gagal mengarsipkan Kelas Mapel",
        });
        return;
      }
      setDeleteClassModalOpen(false);
      setActionFeedback({
        type: "success",
        message: json.message || "Kelas Mapel berhasil diarsipkan.",
      });
      if (onCourseDeleted) {
        onCourseDeleted();
      } else {
        await fetchClassDetail(activeCourseId || course._id);
      }
    } catch {
      setActionFeedback({
        type: "error",
        message: "Terjadi kesalahan koneksi saat mengarsipkan Kelas Mapel",
      });
    } finally {
      setArchivingClass(false);
    }
  };

  const handleRestoreMapelClass = async () => {
    if (!course || restoringClass) return;
    setRestoringClass(true);
    setActionFeedback(null);
    try {
      const res = await fetch(`/api/guru/classes/${course._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setActionFeedback({
          type: "error",
          message: json.message || "Gagal memulihkan Kelas Mapel dari arsip",
        });
        return;
      }
      setActionFeedback({
        type: "success",
        message: json.message || "Kelas Mapel berhasil dipulihkan ke Kelas Aktif.",
      });
      if (onCourseRestored) {
        onCourseRestored();
      } else {
        await fetchClassDetail(activeCourseId || course._id);
      }
    } catch {
      setActionFeedback({
        type: "error",
        message: "Terjadi kesalahan koneksi saat memulihkan Kelas Mapel",
      });
    } finally {
      setRestoringClass(false);
    }
  };

  const handleConfirmDeleteMapelClass = async () => {
    if (!course || deletingClass) return;
    setDeletingClass(true);
    setActionFeedback(null);
    try {
      const res = await fetch(`/api/guru/classes/${course._id}?permanent=true`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setActionFeedback({
          type: "error",
          message: json.message || "Gagal menghapus Kelas Mapel secara permanen",
        });
        return;
      }
      setDeleteClassModalOpen(false);
      if (onCourseDeleted) {
        onCourseDeleted();
      } else {
        router.push(defaultBackHref);
      }
    } catch {
      setActionFeedback({
        type: "error",
        message: "Terjadi kesalahan koneksi saat menghapus Kelas Mapel",
      });
    } finally {
      setDeletingClass(false);
    }
  };

  const handleConfirmDeleteItem = async () => {
    if (!course || !deleteItemTarget || deletingItem) return;
    setDeletingItem(true);
    try {
      let endpoint = "";
      if (deleteItemTarget.type === "assignment") {
        endpoint = `/api/guru/assignments/${deleteItemTarget.id}`;
      } else if (deleteItemTarget.type === "quiz") {
        endpoint = `/api/guru/quizzes/${deleteItemTarget.id}`;
      } else {
        endpoint = `/api/guru/classes/${course._id}/materials?materialId=${encodeURIComponent(
          deleteItemTarget.id
        )}`;
      }

      const res = await fetch(endpoint, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        alert(json.message || "Gagal menghapus item kelas");
        return;
      }
      setDeleteItemTarget(null);
      await fetchClassDetail(activeCourseId || course._id);
    } catch {
      alert("Terjadi kesalahan koneksi saat menghapus item kelas");
    } finally {
      setDeletingItem(false);
    }
  };

  if (loading && !course) {
    return (
      <div className="flex min-h-[400px] flex-col items-center justify-center gap-3">
        <Loader2 className="size-8 animate-spin text-[#0066FF]" />
        <p className="text-sm font-semibold text-slate-500">Memuat detail kelas...</p>
      </div>
    );
  }

  // 403 Forbidden
  if (errorStatus === 403) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center mt-12 animate-in fade-in">
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 mb-4">
          <ShieldAlert className="size-8" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Akses Ditolak</h2>
        <p className="mt-2 text-sm text-slate-600">
          {errorMessage || "Anda belum memiliki hak akses untuk membuka kelas ini."}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href={defaultBackHref}
            className="rounded-xl bg-[#0066FF] px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#0052cc] transition"
          >
            Kembali ke {defaultBackLabel}
          </Link>
        </div>
      </div>
    );
  }

  // 404 Not Found
  if (errorStatus === 404 || !course) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-red-50 p-8 text-center mt-12 animate-in fade-in">
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-red-100 text-red-600 mb-4">
          <AlertCircle className="size-8" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Kelas Tidak Ditemukan</h2>
        <p className="mt-2 text-sm text-slate-600">
          {errorMessage || "Kelas yang Anda tuju tidak tersedia atau belum aktif."}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href={defaultBackHref}
            className="rounded-xl bg-slate-800 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-slate-700 transition"
          >
            Kembali ke {defaultBackLabel}
          </Link>
          <button
            onClick={() => fetchClassDetail()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
          >
            <RefreshCw className="size-4" />
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  const teacherName = course.teacher
    ? `${course.teacher.name}${course.teacher.degree ? `, ${course.teacher.degree}` : ""}`
    : "Guru Pengampu";

  const isStudentView =
    role === "siswa" || mode === "student" || course.currentUserRole === "siswa";
  const displayCourseTitle = isStudentView
    ? course.subject?.name || course.name
    : course.name;

  const siblings = course.siblingClasses || [];

  return (
    <div className="animate-fade-up space-y-6 pb-12">
      {/* Navigation Breadcrumb */}
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
        <Link
          href={defaultBackHref}
          className="hover:text-[#0066FF] flex items-center gap-1 transition"
        >
          <ChevronLeft className="size-4" />
          {defaultBackLabel}
        </Link>
        <span>/</span>
        <span className="text-slate-800 font-bold">
          {isStudentView
            ? displayCourseTitle
            : `${course.rombel ? `${course.rombel.name} - ` : ""}${
                course.subject?.name ? `${course.subject.name} (${course.name})` : course.name
              }`}
        </span>
      </div>

      {/* Archived Classroom Read-Only Notice Banner */}
      {isArchivedClass ? (
        <div className="rounded-2xl border border-slate-300 bg-slate-100 p-4 text-center shadow-xs">
          <p className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
            Kelas Arsip — Mode Riwayat Akademik (Baca-Saja)
          </p>
          <p className="mt-0.5 text-xs text-slate-700">
            Kelas Mapel ini telah diarsipkan
            {course.archivedAt
              ? ` pada ${new Date(course.archivedAt).toLocaleDateString("id-ID", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}`
              : ""}
            . Seluruh riwayat penugasan, kuis, materi, submisi, dan nilai dapat ditinjau, namun
            pembuatan tugas/kuis baru serta perubahan data dinonaktifkan.
          </p>
        </div>
      ) : isReadOnly ? (
        /* Staff Read-Only Notice Banner (ONLY for Kurikulum & Kepsek, NOT Admin) */
        <div className="rounded-2xl border border-blue-200 bg-blue-50/90 p-4 text-center shadow-xs">
          <p className="text-xs font-bold text-blue-900 uppercase tracking-wide">
            Mode Pratinjau Staf (Baca-Saja)
          </p>
          <p className="mt-0.5 text-xs text-blue-700">
            Anda memantau aktivitas kelas mapel ini secara menyeluruh (Tugas, Ulangan Harian,
            Materi, dan Daftar Siswa). Seluruh aksi mutasi dan pengunggahan jawaban dinonaktifkan.
          </p>
        </div>
      ) : null}

      {actionFeedback && (
        <div
          role="alert"
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-xs ${
            actionFeedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {actionFeedback.type === "success" ? (
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="size-4 shrink-0 text-rose-600" />
            )}
            <span>{actionFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="font-bold hover:underline"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Sibling Course Class Switcher (for Rombel with multiple mapel) */}
      {siblings.length > 1 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Pilih Mata Pelajaran di Kelas {course.rombel?.name || "Ini"}:
            </span>
            <span className="text-[11px] text-slate-400 font-medium">
              {siblings.length} Mapel Terbuka
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {siblings.map((sc) => {
              const isSelected = String(sc._id) === String(activeCourseId || course._id);
              return (
                <button
                  key={sc._id}
                  type="button"
                  onClick={() => handleSelectSibling(sc._id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition shadow-xs ${
                    isSelected
                      ? "bg-blue-600 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <BookOpen className="size-3.5" />
                  <span>{isStudentView ? sc.subjectName || sc.name : sc.name}</span>
                  <span className={`text-[10px] ${isSelected ? "text-blue-100" : "text-slate-400"}`}>
                    ({sc.teacherName.split(",")[0]})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Hero Banner Header matching Figma PWPB banner */}
      <div
        className={`relative min-h-[160px] overflow-hidden rounded-2xl p-8 text-white shadow-sm flex flex-col justify-end ${
          isArchivedClass
            ? "bg-gradient-to-r from-slate-800 via-slate-700 to-slate-600"
            : "bg-gradient-to-r from-[#20103f] via-[#4d32a8] to-[#6d4ee9]"
        }`}
      >
        <div className="absolute right-[-40px] top-[-40px] size-48 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="rounded bg-white/20 backdrop-blur-xs px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                {course.subject?.category || "Kejuruan"}
              </span>
              {!isStudentView && course.subject?.name && (
                <span className="rounded bg-white/25 backdrop-blur-xs px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                  Mapel: {course.subject.name}
                </span>
              )}
              {course.rombel?.name && (
                <span className="rounded bg-white/20 backdrop-blur-xs px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                  Rombel: {course.rombel.name}
                </span>
              )}
              {isArchivedClass && (
                <span className="rounded bg-amber-400/30 backdrop-blur-xs px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-100">
                  Arsip (Baca-Saja)
                </span>
              )}
            </div>
            <h1 className="font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-[-0.02em]">
              {displayCourseTitle}
            </h1>
            <p className="mt-1 text-sm font-medium text-purple-100 flex items-center gap-2">
              <GraduationCap className="size-4" />
              {teacherName}
            </p>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-end">
              {isArchivedClass ? (
                <>
                  <button
                    type="button"
                    disabled={restoringClass}
                    onClick={handleRestoreMapelClass}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`size-3.5 ${restoringClass ? "animate-spin" : ""}`}
                    />
                    <span>{restoringClass ? "Memulihkan..." : "Pulihkan Kelas"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteClassModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/90 hover:bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                    <span>Hapus Permanen</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setDeleteClassModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/90 hover:bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                  <span>Hapus Kelas Mapel</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Aktivitas Kelas */}
      <div className="space-y-6">
        {/* CONTENT / TUGAS & KUIS */}
        <section className="space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-extrabold text-slate-900 flex items-center gap-2">
              <BookOpen className="size-5 text-[#0066FF]" />
              Aktivitas Kelas
            </h2>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                {course.assignments.length} Tugas
              </span>
              <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-blue-700">
                {(course.quizzes || []).length} Ulangan Harian
              </span>
            </div>
          </div>

          {/* List of Activities */}
          <div className="space-y-4">
            {course.assignments.length === 0 && (course.quizzes || []).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-slate-500 shadow-xs">
                <FileText className="mx-auto size-10 text-slate-300 mb-2" />
                <p className="text-sm font-bold text-slate-700">
                  Belum ada aktivitas di kelas ini.
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Guru pengampu belum mempublikasikan tugas atau kuis untuk kelas ini.
                </p>
              </div>
            ) : (
              <>
                {/* 1. QUIZ / ULANGAN HARIAN (Blue Container) */}
                {(course.quizzes || []).map((quiz) => {
                  const dueText = quiz.dueDate
                    ? new Date(quiz.dueDate).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })
                    : "Tanpa batas waktu";

                  const isDone =
                    quiz.submissionStatus === "turned_in" ||
                    quiz.submissionStatus === "graded";

                  const isStaffOrTeacher = ["admin", "kurikulum", "kepsek", "guru"].includes(
                    userRole
                  );
                  const targetUrl = isStaffOrTeacher
                    ? `/guru/quizzes/${quiz._id}`
                    : `/siswa/quiz/${quiz._id}`;

                  return (
                    <div
                      key={quiz._id}
                      onClick={() => router.push(targetUrl)}
                      className="group block cursor-pointer rounded-2xl border border-blue-600 bg-[#2563eb] p-5 text-white shadow-xs transition hover:bg-[#1d4ed8] hover:shadow-md"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3.5">
                          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white backdrop-blur-xs">
                            <HelpCircle className="size-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="rounded bg-white/20 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                                Ulangan Harian
                              </span>
                              <span className="text-[11px] text-blue-100 flex items-center gap-1">
                                <Clock className="size-3" />
                                {Math.round((quiz.durationSeconds || 60) / 60)} Menit &bull;{" "}
                                {quiz.totalQuestions || 0} Soal
                              </span>
                            </div>
                            <h3 className="mt-1 text-base font-extrabold text-white leading-snug group-hover:underline">
                              {quiz.title}
                            </h3>
                            {quiz.description && (
                              <p className="mt-1 text-xs text-blue-100 line-clamp-2">
                                {quiz.description}
                              </p>
                            )}
                            <p className="mt-2 text-xs text-blue-100 flex items-center gap-1.5 font-medium">
                              <Calendar className="size-3.5 text-blue-200" />
                              <span>Deadline: {dueText}</span>
                            </p>
                          </div>
                        </div>

                        {/* Status Badge & Action Buttons */}
                        <div className="shrink-0 flex flex-col sm:flex-row items-end sm:items-center gap-2">
                          <span
                            className={`rounded-xl px-3 py-1 text-xs font-black uppercase tracking-wider shadow-xs ${
                              isStaffOrTeacher
                                ? "bg-white/20 text-white backdrop-blur-xs"
                                : isDone
                                ? "bg-white text-blue-700"
                                : quiz.submissionStatus === "late"
                                ? "bg-rose-500 text-white"
                                : "bg-white/25 text-white backdrop-blur-xs"
                            }`}
                          >
                            {isStaffOrTeacher
                              ? `${quiz.totalQuestions || 0} Soal`
                              : isDone
                              ? quiz.score !== null && quiz.score !== undefined
                                ? `Nilai: ${quiz.score}`
                                : "Selesai"
                              : quiz.submissionStatus === "late"
                              ? "Terlambat"
                              : "Belum dikerjakan"}
                          </span>
                          {isAdmin && !isArchivedClass && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteItemTarget({
                                  type: "quiz",
                                  id: quiz._id,
                                  title: quiz.title,
                                });
                              }}
                              title={`Hapus Kuis ${quiz.title}`}
                              className="inline-flex items-center gap-1 rounded-xl bg-rose-500/90 hover:bg-rose-600 px-2.5 py-1 text-xs font-bold text-white shadow-xs transition cursor-pointer"
                            >
                              <Trash2 className="size-3" />
                              <span>Hapus</span>
                            </button>
                          )}
                          <Link
                            href={targetUrl}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1 text-xs font-bold text-blue-700 shadow-xs transition hover:bg-blue-50"
                          >
                            <span>Detail</span>
                            <ExternalLink className="size-3" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* 2. TUGAS (White Container) */}
                {course.assignments.map((assignment) => {
                  const dueText = assignment.dueDate
                    ? new Date(assignment.dueDate).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })
                    : "Tanpa batas waktu";

                  const isStaffOrTeacher = ["admin", "kurikulum", "kepsek", "guru"].includes(
                    userRole
                  );
                  const targetUrl = isStaffOrTeacher
                    ? `/guru/assignments/${assignment._id}`
                    : `/siswa/assignments/${assignment._id}`;

                  return (
                    <div
                      key={assignment._id}
                      onClick={() => router.push(targetUrl)}
                      className="group block cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xs transition hover:border-slate-300 hover:shadow-md"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3.5">
                          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                            <FileText className="size-5" />
                          </div>
                          <div>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
                              Tugas
                            </span>
                            <h3 className="mt-1 text-base font-extrabold text-slate-900 leading-snug group-hover:text-blue-600 transition">
                              {assignment.title}
                            </h3>
                            {assignment.description && (
                              <p className="mt-1 text-xs text-slate-500 line-clamp-2">
                                {assignment.description}
                              </p>
                            )}
                            <p className="mt-2 text-xs text-slate-500 flex items-center gap-1.5 font-medium">
                              <Calendar className="size-3.5 text-slate-400" />
                              <span>Deadline: {dueText}</span>
                            </p>
                          </div>
                        </div>

                        {/* Status Badge & Action Buttons */}
                        <div className="shrink-0 flex flex-col sm:flex-row items-end sm:items-center gap-2">
                          <span
                            className={`rounded-xl px-3 py-1 text-xs font-black uppercase tracking-wider ${
                              isStaffOrTeacher
                                ? "bg-slate-100 text-slate-700"
                                : assignment.submissionStatus === "graded"
                                ? "bg-emerald-100 text-emerald-700"
                                : assignment.submissionStatus === "turned_in"
                                ? "bg-blue-100 text-blue-700"
                                : assignment.submissionStatus === "late"
                                ? "bg-rose-100 text-rose-700"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {isStaffOrTeacher
                              ? `${assignment.maxScore} Poin`
                              : assignment.submissionStatus === "graded"
                              ? `Nilai: ${assignment.score}`
                              : assignment.submissionStatus === "turned_in"
                              ? "Diserahkan"
                              : assignment.submissionStatus === "late"
                              ? "Terlambat"
                              : "Belum dikerjakan"}
                          </span>
                          {isAdmin && !isArchivedClass && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteItemTarget({
                                  type: "assignment",
                                  id: assignment._id,
                                  title: assignment.title,
                                });
                              }}
                              title={`Hapus Tugas ${assignment.title}`}
                              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-600 transition cursor-pointer"
                            >
                              <Trash2 className="size-3" />
                              <span>Hapus</span>
                            </button>
                          )}
                          <Link
                            href={targetUrl}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
                          >
                            <span>Detail</span>
                            <ExternalLink className="size-3" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>

          {/* Materials Section */}
          {course.materials && course.materials.length > 0 && (
            <div className="mt-8 space-y-4">
              <h3 className="font-[family-name:var(--font-display)] text-lg font-extrabold text-slate-900">
                Materi Pembelajaran
              </h3>
              <div className="grid gap-3">
                {course.materials.map((mat) => (
                  <div
                    key={mat._id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="flex size-9 items-center justify-center rounded-xl bg-purple-50 text-purple-600 shrink-0">
                          <BookOpen className="size-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-bold text-slate-900">{mat.title}</h4>
                          {mat.description && (
                            <p className="text-xs text-slate-600 mt-1">{mat.description}</p>
                          )}
                          {mat.attachments && mat.attachments.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-2">
                              {mat.attachments.map((att, attIdx) => (
                                <a
                                  key={attIdx}
                                  href={`/api/files/download?url=${encodeURIComponent(att.url)}`}
                                  download={att.name}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition"
                                >
                                  <Download className="size-3" />
                                  {att.name}
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {isAdmin && !isArchivedClass && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteItemTarget({
                              type: "material",
                              id: mat._id,
                              title: mat.title,
                            })
                          }
                          title={`Hapus Materi ${mat.title}`}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-600 transition shrink-0 cursor-pointer"
                        >
                          <Trash2 className="size-3" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Section: File yang dibagi */}
      {course.sharedFiles && course.sharedFiles.length > 0 && (
        <section className="mt-8 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-extrabold text-slate-900">
              File yang dibagi
            </h2>
            <span className="text-xs font-semibold text-slate-500">
              {course.sharedFiles.length} Berkas
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {course.sharedFiles.map((file, idx) => {
              const icon = file.type?.includes("pdf") ? (
                <FileArchive className="size-6 text-rose-500" />
              ) : file.type?.includes("doc") ? (
                <FileText className="size-6 text-blue-500" />
              ) : (
                <PlaySquare className="size-6 text-purple-500" />
              );

              const downloadUrl = `/api/files/download?url=${encodeURIComponent(file.url)}`;

              return (
                <div
                  key={idx}
                  className="rounded-xl border border-[#e4e6ef] bg-white p-4 shadow-xs hover:border-[#674ce7] transition group"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="grid size-11 place-items-center rounded-xl bg-slate-100 shrink-0 group-hover:bg-purple-50 transition">
                      {icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className="text-xs font-extrabold text-slate-900 truncate"
                        title={file.name}
                      >
                        {file.name}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {file.size || "1.0 MB"}
                      </p>
                    </div>
                    <a
                      href={downloadUrl}
                      download={file.name}
                      className="p-1.5 text-slate-400 hover:text-[#0066FF] transition rounded-lg hover:bg-slate-100"
                      title="Download berkas"
                    >
                      <Download className="size-4" />
                    </a>
                  </div>
                  <AttachmentMediaPreview url={file.url} name={file.name} type={file.type} />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Admin Archive / Permanent Delete Mapel Class Confirmation Modal */}
      {deleteClassModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-in fade-in"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
                <Trash2 className="size-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {isArchivedClass
                    ? `Hapus Permanen Kelas Arsip ${course.name}?`
                    : `Arsipkan atau Hapus Kelas Mapel ${course.name}?`}
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  {isArchivedClass
                    ? "Tindakan ini akan menghapus Kelas Mapel yang telah diarsipkan beserta seluruh riwayat akademiknya secara permanen dan tidak dapat dipulihkan."
                    : "Untuk melindungi riwayat nilai dan submisi siswa, Anda disarankan mengarsipkan kelas ke Kelas Arsip. Penghapusan permanen akan menghapus seluruh data akademik kelas ini."}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1">
              <p className="font-bold text-slate-900">Data Kelas Terkait:</p>
              <p>
                &bull; Mata Pelajaran: <strong>{course.subject?.name || course.name}</strong>
              </p>
              <p>
                &bull; Rombel: <strong>{course.rombel?.name || "-"}</strong> ({course.studentCount}{" "}
                Siswa)
              </p>
              <p>
                &bull; Aktivitas: <strong>{course.assignments.length} Tugas</strong>,{" "}
                <strong>{(course.quizzes || []).length} Kuis</strong>,{" "}
                <strong>{(course.materials || []).length} Materi</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={deletingClass || archivingClass}
                onClick={() => setDeleteClassModalOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              {!isArchivedClass && (
                <button
                  type="button"
                  disabled={archivingClass || deletingClass}
                  onClick={handleArchiveMapelClass}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
                >
                  {archivingClass ? "Mengarsipkan..." : "Arsipkan Kelas"}
                </button>
              )}
              <button
                type="button"
                disabled={deletingClass || archivingClass}
                onClick={handleConfirmDeleteMapelClass}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {deletingClass ? "Menghapus..." : "Hapus Permanen"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Delete Assignment / Quiz / Material Confirmation Modal */}
      {deleteItemTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-in fade-in"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
                <Trash2 className="size-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Hapus{" "}
                  {deleteItemTarget.type === "quiz"
                    ? "Kuis"
                    : deleteItemTarget.type === "assignment"
                    ? "Tugas"
                    : "Materi"}
                  ?
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Apakah Anda yakin ingin menghapus{" "}
                  <strong className="text-slate-900">{deleteItemTarget.title}</strong> dari
                  kelas mapel ini?
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => setDeleteItemTarget(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingItem}
                onClick={handleConfirmDeleteItem}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {deletingItem ? "Menghapus..." : "Ya, Hapus"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
