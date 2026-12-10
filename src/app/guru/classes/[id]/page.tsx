"use client";

import { use, useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deleteMediaAsset, uploadMediaFile } from "@/lib/media-upload";
import { AttachmentMediaPreview } from "@/components/media/AttachmentMediaPreview";
import {
  Users,
  Plus,
  Copy,
  Check,
  FileText,
  HelpCircle,
  MessageSquare,
  SlidersHorizontal,
  ArrowUpDown,
  X,
  ChevronDown,
  Download,
  Trash2,
  Send,
  Edit2,
  Lock,
} from "lucide-react";
import { Button, Spinner } from "@/components/ui";

interface EnrolledStudent {
  _id: string;
  name: string;
  nisn?: string;
  email: string;
}

interface ClassAssignment {
  _id: string;
  title: string;
  type: string;
  dueDate?: string;
  maxScore: number;
}

interface SharedFile {
  name: string;
  url: string;
  type?: string;
  size?: string;
}

interface ClassQuizItem {
  _id: string;
  title: string;
  isPublished?: boolean;
  questions?: Array<unknown>;
  updatedAt?: string;
}

interface CourseClassDetail {
  _id: string;
  name: string;
  code: string;
  password?: string;
  enrollmentMethod?: "rombel" | "invitation";
  bannerColor?: string;
  subjectId?: {
    _id: string;
    name: string;
    code: string;
    category?: string;
  };
  classRombelId?: {
    _id: string;
    name: string;
    grade: string;
  };
  studentIds: EnrolledStudent[];
  sharedFiles?: SharedFile[];
  assignments: ClassAssignment[];
  quizzes?: ClassQuizItem[];
  isArchived?: boolean;
  archivedAt?: string | null;
  isReadOnly?: boolean;
  currentUserRole?: string;
}

interface ClassPostItem {
  _id: string;
  type: "announcement" | "assignment" | "quiz";
  title?: string;
  content: string;
  refId?: string;
  attachments?: SharedFile[];
  comments?: Array<{
    userName?: string;
    senderName: string;
    senderRole: string;
    message: string;
    createdAt: string;
  }>;
  createdAt: string;
}

export default function GuruClassDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();

  const [courseClass, setCourseClass] = useState<CourseClassDetail | null>(null);
  const [posts, setPosts] = useState<ClassPostItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Student dropdown toggle
  const [studentsDropdownOpen, setStudentsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Add file modal
  const [addFileModalOpen, setAddFileModalOpen] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [newFileUrl, setNewFileUrl] = useState("");
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Post comments state
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [postCommentInput, setPostCommentInput] = useState<{ [postId: string]: string }>({});
  const [submittingCommentId, setSubmittingCommentId] = useState<string | null>(null);

  const [copiedCode, setCopiedCode] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);

  // Filter & Sort state
  const [filterType, setFilterType] = useState<"all" | "assignment" | "quiz" | "announcement">("all");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "title" | "title-desc">("newest");
  const [filterDropdownOpen, setFilterDropdownOpen] = useState(false);
  const [sortDropdownOpen, setSortDropdownOpen] = useState(false);

  // Edit Mapel Class Name state (Task 1: Name remains editable, Rombel is immutable)
  const [editingClassName, setEditingClassName] = useState(false);
  const [classNameInput, setClassNameInput] = useState("");
  const [savingClassName, setSavingClassName] = useState(false);

  async function handleSaveClassName(e: React.FormEvent) {
    e.preventDefault();
    if (!courseClass || !classNameInput.trim()) return;
    setSavingClassName(true);
    try {
      const res = await fetch(`/api/guru/classes/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: classNameInput.trim() }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setCourseClass((prev) =>
          prev ? { ...prev, name: classNameInput.trim() } : prev
        );
        setEditingClassName(false);
      } else {
        alert(json.message || "Gagal memperbarui nama kelas");
      }
    } catch {
      alert("Terjadi kesalahan saat menyimpan nama kelas");
    } finally {
      setSavingClassName(false);
    }
  }

  useEffect(() => {
    async function fetchData() {
      try {
        const [classRes, postsRes] = await Promise.all([
          fetch(`/api/guru/classes/${id}`),
          fetch(`/api/guru/classes/${id}/posts`),
        ]);

        const classJson = await classRes.json();
        const postsJson = await postsRes.json();

        if (classJson.success) {
          setCourseClass(classJson.data);
        }
        if (postsJson.success) {
          setPosts(postsJson.data);
        }
      } catch (err) {
        console.error("Gagal memuat detail kelas:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [id]);

  // Click outside to close student dropdown
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setStudentsDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleCopyCode() {
    if (!courseClass) return;
    navigator.clipboard.writeText(courseClass.code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

  async function handleAddSharedFile(e: React.FormEvent) {
    e.preventDefault();
    if (!courseClass) return;

    setUploadingFile(true);
    try {
      let fileData: SharedFile;

      if (selectedUploadFile) {
        const uploaded = await uploadMediaFile({
          file: selectedUploadFile,
          category: "class-posts",
          entityId: id,
          courseClassId: id,
        });

        fileData = {
          name: uploaded.name,
          url: uploaded.url,
          type: uploaded.type,
          size: uploaded.size,
        };
      } else if (newFileName.trim() && newFileUrl.trim()) {
        fileData = {
          name: newFileName.trim(),
          url: newFileUrl.trim(),
          type: "link",
          size: "Link Dokumen",
        };
      } else {
        alert("Pilih file untuk diunggah atau masukkan URL dokumen");
        setUploadingFile(false);
        return;
      }

      const newFiles = [...(courseClass.sharedFiles || []), fileData];

      const res = await fetch(`/api/guru/classes/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sharedFiles: newFiles }),
      });
      const json = await res.json();
      if (json.success) {
        setCourseClass((prev) => (prev ? { ...prev, sharedFiles: newFiles } : prev));
        setAddFileModalOpen(false);
        setSelectedUploadFile(null);
        setNewFileName("");
        setNewFileUrl("");
      }
    } catch (err) {
      console.error("Gagal menambahkan file:", err);
      alert("Terjadi kesalahan saat menambahkan file");
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleDeleteSharedFile(idx: number) {
    if (!courseClass || !window.confirm("Hapus file yang dibagikan ini?")) return;
    const currentFiles = courseClass.sharedFiles || [];
    const removedFile = currentFiles[idx];
    const newFiles = currentFiles.filter((_, i) => i !== idx);

    try {
      const res = await fetch(`/api/guru/classes/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sharedFiles: newFiles }),
      });
      const json = await res.json();
      if (json.success) {
        setCourseClass((prev) => (prev ? { ...prev, sharedFiles: newFiles } : prev));
        if (removedFile?.url) {
          void deleteMediaAsset({ url: removedFile.url });
        }
      }
    } catch (err) {
      console.error("Gagal menghapus file:", err);
    }
  }

  async function handleAddPostComment(postId: string) {
    const message = postCommentInput[postId]?.trim();
    if (!message) return;

    setSubmittingCommentId(postId);
    try {
      const res = await fetch(`/api/guru/classes/${id}/posts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "comment",
          postId,
          message,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setPosts((prev) =>
          prev.map((p) => (p._id === postId ? json.data : p))
        );
        setPostCommentInput((prev) => ({ ...prev, [postId]: "" }));
      }
    } catch (err) {
      console.error("Gagal mengirim komentar:", err);
    } finally {
      setSubmittingCommentId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!courseClass) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">Kelas tidak ditemukan</h2>
        <p className="mt-2 text-xs text-slate-500">
          Kelas ini mungkin telah dihapus atau Anda tidak memiliki akses.
        </p>
        <Link href="/guru/classes" className="mt-4 inline-block">
          <Button variant="outline" size="sm">Kembali ke Kelas Saya</Button>
        </Link>
      </div>
    );
  }

  const studentsList = courseClass.studentIds || [];
  const sharedFiles = courseClass.sharedFiles || [];
  const draftQuizzes = (courseClass.quizzes || []).filter(
    (q) => q.isPublished === false
  );

  const filteredPosts = posts
    .filter((post) => {
      if (filterType === "all") return true;
      return post.type === filterType;
    })
    .sort((a, b) => {
      if (sortBy === "newest") {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortBy === "oldest") {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortBy === "title") {
        return (a.title || "").localeCompare(b.title || "");
      }
      if (sortBy === "title-desc") {
        return (b.title || "").localeCompare(a.title || "");
      }
      return 0;
    });

  return (
    <div className="space-y-6 pb-20">
      {/* Top Header matching Screenshot 1 Right */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Kelas Aktif</h1>
          <p className="text-xs text-slate-500">
            Kelola jadwal Learnix dan daftar siswa Anda.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Filter Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setFilterDropdownOpen((prev) => !prev);
                setSortDropdownOpen(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-xs transition ${
                filterType !== "all"
                  ? "border-blue-500 bg-blue-50 text-blue-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <SlidersHorizontal className="size-3.5 text-slate-400" />
              <span>
                Filter:{" "}
                {filterType === "all"
                  ? "Semua"
                  : filterType === "assignment"
                  ? "Tugas"
                  : filterType === "quiz"
                  ? "Kuis"
                  : "Pengumuman"}
              </span>
              <ChevronDown className="size-3 text-slate-400" />
            </button>

            {filterDropdownOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-50 text-xs text-slate-700 animate-in fade-in">
                <button
                  type="button"
                  onClick={() => {
                    setFilterType("all");
                    setFilterDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg font-medium ${
                    filterType === "all" ? "bg-blue-50 text-blue-600 font-semibold" : "hover:bg-slate-50"
                  }`}
                >
                  <span>Semua</span>
                  {filterType === "all" && <Check className="size-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFilterType("assignment");
                    setFilterDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg font-medium ${
                    filterType === "assignment" ? "bg-blue-50 text-blue-600 font-semibold" : "hover:bg-slate-50"
                  }`}
                >
                  <span>Tugas</span>
                  {filterType === "assignment" && <Check className="size-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFilterType("quiz");
                    setFilterDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg font-medium ${
                    filterType === "quiz" ? "bg-blue-50 text-blue-600 font-semibold" : "hover:bg-slate-50"
                  }`}
                >
                  <span>Ulangan / Kuis</span>
                  {filterType === "quiz" && <Check className="size-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFilterType("announcement");
                    setFilterDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg font-medium ${
                    filterType === "announcement" ? "bg-blue-50 text-blue-600 font-semibold" : "hover:bg-slate-50"
                  }`}
                >
                  <span>Pengumuman</span>
                  {filterType === "announcement" && <Check className="size-3.5" />}
                </button>
              </div>
            )}
          </div>

          {/* Sort Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setSortDropdownOpen((prev) => !prev);
                setFilterDropdownOpen(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-xs transition ${
                sortBy !== "newest"
                  ? "border-blue-500 bg-blue-50 text-blue-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <ArrowUpDown className="size-3.5 text-slate-400" />
              <span>
                Urutkan:{" "}
                {sortBy === "newest"
                  ? "Terbaru"
                  : sortBy === "oldest"
                  ? "Terlama"
                  : sortBy === "title"
                  ? "Judul (A-Z)"
                  : "Judul (Z-A)"}
              </span>
              <ChevronDown className="size-3 text-slate-400" />
            </button>

            {sortDropdownOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-40 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-50 text-xs text-slate-700 animate-in fade-in">
                <button
                  type="button"
                  onClick={() => {
                    setSortBy("newest");
                    setSortDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg font-medium ${
                    sortBy === "newest" ? "bg-blue-50 text-blue-600 font-semibold" : "hover:bg-slate-50"
                  }`}
                >
                  <span>Terbaru</span>
                  {sortBy === "newest" && <Check className="size-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSortBy("oldest");
                    setSortDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg font-medium ${
                    sortBy === "oldest" ? "bg-blue-50 text-blue-600 font-semibold" : "hover:bg-slate-50"
                  }`}
                >
                  <span>Terlama</span>
                  {sortBy === "oldest" && <Check className="size-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSortBy("title");
                    setSortDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg font-medium ${
                    sortBy === "title" ? "bg-blue-50 text-blue-600 font-semibold" : "hover:bg-slate-50"
                  }`}
                >
                  <span>Judul (A-Z)</span>
                  {sortBy === "title" && <Check className="size-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSortBy("title-desc");
                    setSortDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg font-medium ${
                    sortBy === "title-desc" ? "bg-blue-50 text-blue-600 font-semibold" : "hover:bg-slate-50"
                  }`}
                >
                  <span>Judul (Z-A)</span>
                  {sortBy === "title-desc" && <Check className="size-3.5" />}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {courseClass.isArchived ? (
        <div className="rounded-2xl border border-slate-300 bg-slate-100 p-4 text-center shadow-xs">
          <p className="text-xs font-extrabold uppercase tracking-wide text-slate-900">
            Kelas Arsip — Mode Riwayat (Baca-Saja)
          </p>
          <p className="mt-1 text-xs text-slate-700">
            Kelas Mapel ini telah diarsipkan. Anda dapat meninjau riwayat materi, tugas, kuis, dan
            submisi siswa, namun pembuatan tugas/kuis baru serta pengubahan data dinonaktifkan.
          </p>
        </div>
      ) : courseClass.isReadOnly ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center">
          <p className="text-xs font-bold text-amber-800">
            Mode Pratinjau Staf ({courseClass.currentUserRole?.toUpperCase()})
          </p>
          <p className="mt-1 text-xs text-amber-700">
            Tampilan kelas ini bersifat baca-saja. Anda dapat memantau aktivitas kelas, namun tidak dapat membuat tugas/kuis, mengunggah berkas, atau memposting komentar.
          </p>
        </div>
      ) : null}

      {/* Hero Blue Banner matching Screenshot 1 Right */}
      <div
        className={`relative overflow-visible rounded-3xl p-8 sm:p-10 text-white shadow-sm ${
          courseClass.isArchived
            ? "bg-gradient-to-r from-slate-800 to-slate-700"
            : "bg-blue-600"
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {courseClass.subjectId?.name && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/25 px-3 py-1 text-[11px] font-extrabold text-white backdrop-blur-xs">
                  Mapel: {courseClass.subjectId.name} ({courseClass.subjectId.code})
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-xs">
                <Lock className="size-3" />
                Rombel (Permanen):{" "}
                <strong>{courseClass.classRombelId?.name || "Belum Ditetapkan"}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-blue-100 backdrop-blur-xs">
                {courseClass.enrollmentMethod === "rombel"
                  ? "Metode: Otomatis Rombel"
                  : "Metode: Kode Undangan"}
              </span>
              {courseClass.code && (
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/20 hover:bg-white/30 px-3 py-1 text-[11px] font-bold text-white transition cursor-pointer"
                  title="Salin Kode Kelas"
                >
                  <span>Kode: {courseClass.code}</span>
                  {copiedCode ? <Check className="size-3" /> : <Copy className="size-3" />}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                {courseClass.name}
              </h2>
            </div>
            {courseClass.classRombelId?.name && (
              <p className="mt-1 text-xs text-blue-100 font-medium">
                {courseClass.subjectId?.name
                  ? `${courseClass.subjectId.name} • `
                  : ""}
                Rombel {courseClass.classRombelId.name} •{" "}
                {studentsList.length} Siswa Terdaftar
              </p>
            )}
          </div>

          {/* Student Count Button with Dropdown matching User Request */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setStudentsDropdownOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-md px-4 py-2 text-sm font-semibold text-white transition shadow-xs"
            >
              <Users className="size-4" />
              <span>{studentsList.length} Siswa</span>
              <ChevronDown className={`size-3.5 transition-transform duration-200 ${studentsDropdownOpen ? "rotate-180" : ""}`} />
            </button>

            {/* Dropdown list of enrolled students */}
            {studentsDropdownOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 sm:w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl z-50 text-slate-800 animate-in fade-in slide-in-from-top-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2 px-1">
                  <span className="text-xs font-bold text-slate-900">
                    Daftar Siswa ({studentsList.length})
                  </span>
                  <span className="text-[10px] text-slate-400">Kelas {courseClass.name}</span>
                </div>

                <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 pr-1 mt-1">
                  {studentsList.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-400">
                      Belum ada siswa yang terdaftar di kelas ini.
                    </p>
                  ) : (
                    studentsList.map((st, i) => (
                      <div
                        key={st._id || i}
                        className="flex items-center gap-2.5 py-2 px-1.5 hover:bg-slate-50 rounded-lg transition"
                      >
                        <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-600 font-bold text-xs">
                          {st.name ? st.name.charAt(0).toUpperCase() : "S"}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {st.name}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {st.nisn ? `NISN: ${st.nisn}` : st.email}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Grid: Feed on Left, Shared Files on Right */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Stream/Feed */}
        <div className="lg:col-span-8 space-y-4">
          {!courseClass.isReadOnly &&
            !courseClass.isArchived &&
            draftQuizzes.length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-amber-100 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    Draf Kuis Kelas Ini ({draftQuizzes.length})
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Belum dipublikasikan ke siswa
                  </span>
                </div>
                <div className="space-y-2">
                  {draftQuizzes.map((dq) => (
                    <div
                      key={dq._id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-white px-4 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {dq.title?.trim() || "Draf Kuis Tanpa Judul"}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {Array.isArray(dq.questions) ? dq.questions.length : 0} Soal
                          {dq.updatedAt
                            ? ` • Diperbarui ${new Date(dq.updatedAt).toLocaleDateString("id-ID")}`
                            : ""}
                        </p>
                      </div>
                      <Link
                        href={`/guru/quizzes/${dq._id}/edit`}
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition"
                      >
                        <Edit2 className="size-3" />
                        <span>Lanjutkan Edit</span>
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            )}

          {posts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-slate-500 shadow-xs">
              <div className="mx-auto size-12 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 mb-3">
                <FileText className="size-6" />
              </div>
              <h4 className="text-sm font-semibold text-slate-800">
                Belum ada postingan atau aktivitas di kelas ini.
              </h4>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                Mulai pembelajaran dengan membuat tugas atau kuis untuk siswa di kelas ini.
              </p>
              {!courseClass.isReadOnly && !courseClass.isArchived && (
                <div className="mt-4 flex items-center justify-center gap-2">
                  <Link
                    href={`/guru/assignments/new?classId=${courseClass._id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition"
                  >
                    <Plus className="size-3.5" /> Buat Tugas
                  </Link>
                  <Link
                    href={`/guru/quizzes/new?classId=${courseClass._id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-purple-700 transition"
                  >
                    <HelpCircle className="size-3.5" /> Buat Kuis
                  </Link>
                </div>
              )}
            </div>
          ) : filteredPosts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-slate-500 shadow-xs space-y-3">
              <div className="mx-auto size-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                <SlidersHorizontal className="size-5" />
              </div>
              <h4 className="text-sm font-semibold text-slate-800">
                Tidak ada aktivitas atau tugas yang sesuai filter saat ini.
              </h4>
              <p className="text-xs text-slate-400">
                Coba pilih filter lain atau tampilkan seluruh aktivitas kelas.
              </p>
              <button
                type="button"
                onClick={() => setFilterType("all")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                Reset Filter
              </button>
            </div>
          ) : (
            filteredPosts.map((post) => {
              const isQuiz = post.type === "quiz";
              const targetUrl = post.refId
                ? `/guru/assignments/${post.refId}`
                : null;
              const isExpanded = expandedPostId === post._id;
              const commentsCount = post.comments?.length || 0;

              return (
                <div
                  key={post._id}
                  className={`rounded-2xl border p-5 shadow-xs transition space-y-3 ${
                    isQuiz
                      ? "bg-[#2563eb] border-blue-600 text-white hover:bg-[#1d4ed8]"
                      : "bg-white border-slate-200 text-slate-900 hover:border-blue-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div
                      onClick={() => {
                        if (targetUrl) {
                          router.push(targetUrl);
                        } else {
                          setExpandedPostId(isExpanded ? null : post._id);
                        }
                      }}
                      className={`flex items-start gap-4 flex-1 ${
                        targetUrl ? "cursor-pointer" : "cursor-pointer"
                      }`}
                    >
                      <div
                        className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
                          isQuiz
                            ? "bg-white/20 text-white backdrop-blur-xs"
                            : "bg-blue-50 text-blue-600"
                        }`}
                      >
                        {isQuiz ? (
                          <HelpCircle className="size-5" />
                        ) : (
                          <FileText className="size-5" />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                              isQuiz
                                ? "bg-white/20 text-white"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {isQuiz ? "Ulangan Harian / Kuis" : "Tugas"}
                          </span>
                        </div>
                        <h3
                          className={`mt-1 text-sm font-bold transition ${
                            isQuiz
                              ? "text-white hover:underline"
                              : "text-slate-900 hover:text-blue-600"
                          }`}
                        >
                          {post.title || (isQuiz ? "Ulangan Harian" : "Tugas Baru")}
                        </h3>
                        <p
                          className={`text-xs mt-0.5 ${
                            isQuiz ? "text-blue-100" : "text-slate-400"
                          }`}
                        >
                          {new Date(post.createdAt).toLocaleDateString("id-ID", {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                          })}
                        </p>
                        {post.content && (
                          <p
                            className={`text-xs mt-2 line-clamp-2 rounded-xl p-2.5 ${
                              isQuiz
                                ? "bg-blue-700/50 text-blue-50"
                                : "bg-slate-50 text-slate-600 border border-slate-100"
                            }`}
                          >
                            {post.content}
                          </p>
                        )}
                      </div>
                    </div>

                    {targetUrl ? (
                      <Link
                        href={targetUrl}
                        className={`shrink-0 text-xs font-semibold rounded-lg px-3 py-1.5 transition ${
                          isQuiz
                            ? "bg-white/20 text-white hover:bg-white/30 backdrop-blur-xs"
                            : "text-blue-600 hover:underline"
                        }`}
                      >
                        Buka
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setExpandedPostId(isExpanded ? null : post._id)}
                        className={`shrink-0 text-xs font-semibold rounded-lg px-3 py-1.5 transition ${
                          isQuiz
                            ? "bg-white/20 text-white hover:bg-white/30 backdrop-blur-xs"
                            : "text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {isExpanded ? "Tutup" : "Komentar"}
                      </button>
                    )}
                  </div>

                  {/* Toggle Comments Button */}
                  <div
                    className={`border-t pt-2.5 flex items-center justify-between ${
                      isQuiz ? "border-blue-500/50" : "border-slate-100"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedPostId(isExpanded ? null : post._id)}
                      className={`flex items-center gap-1.5 text-xs font-semibold transition ${
                        isQuiz
                          ? "text-blue-100 hover:text-white"
                          : "text-blue-600 hover:text-blue-700"
                      }`}
                    >
                      <MessageSquare className="size-3.5" />
                      <span>
                        {commentsCount > 0
                          ? `${commentsCount} Komentar Kelas`
                          : "Tulis Komentar Kelas"}
                      </span>
                    </button>
                  </div>

                  {/* Expanded Comments List & Form */}
                  {isExpanded && (
                    <div
                      className={`space-y-3 pt-2 border-t ${
                        isQuiz ? "border-blue-500/50" : "border-slate-100"
                      }`}
                    >
                      {post.comments && post.comments.length > 0 && (
                        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                          {post.comments.map((c, cIdx) => (
                            <div
                              key={cIdx}
                              className={`rounded-xl p-2.5 text-xs space-y-1 ${
                                isQuiz
                                  ? "bg-white/10 text-white"
                                  : "bg-slate-50 text-slate-900"
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold">
                                  {c.userName || c.senderName || "Pengguna"}
                                </span>
                                <span
                                  className={`text-[10px] ${
                                    isQuiz ? "text-blue-200" : "text-slate-400"
                                  }`}
                                >
                                  {new Date(c.createdAt).toLocaleTimeString("id-ID", {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </span>
                              </div>
                              <p
                                className={`leading-relaxed ${
                                  isQuiz ? "text-blue-50" : "text-slate-600"
                                }`}
                              >
                                {c.message}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {!courseClass.isReadOnly ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleAddPostComment(post._id);
                          }}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            placeholder="Tambahkan komentar kelas..."
                            value={postCommentInput[post._id] || ""}
                            onChange={(e) =>
                              setPostCommentInput((prev) => ({
                                ...prev,
                                [post._id]: e.target.value,
                              }))
                            }
                            className={`flex-1 rounded-xl px-3 py-1.5 text-xs focus:outline-none ${
                              isQuiz
                                ? "bg-white/20 text-white placeholder-blue-200 border border-white/20 focus:border-white"
                                : "border border-slate-200 focus:border-blue-500"
                            }`}
                          />
                          <button
                            type="submit"
                            disabled={
                              submittingCommentId === post._id ||
                              !postCommentInput[post._id]?.trim()
                            }
                            className={`rounded-xl p-2 transition ${
                              isQuiz
                                ? "bg-white text-blue-600 hover:bg-blue-50 disabled:opacity-50"
                                : "bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                            }`}
                          >
                            <Send className="size-3.5" />
                          </button>
                        </form>
                      ) : (
                        <p
                          className={`text-[11px] italic ${
                            isQuiz ? "text-blue-200" : "text-slate-400"
                          }`}
                        >
                          Komentar hanya dapat ditulis oleh Pengampu Kelas dan Siswa.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Right Column: File yang dibagi matching Screenshot 1 Right */}
        <div className="lg:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">File yang dibagi</h3>
              {!courseClass.isReadOnly && (
                <button
                  type="button"
                  onClick={() => setAddFileModalOpen(true)}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 transition"
                >
                  + Tambah
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {sharedFiles.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                  Belum ada file yang dibagikan.
                </div>
              ) : (
                sharedFiles.map((file, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 hover:bg-slate-100/80 transition"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                          <FileText className="size-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900 truncate" title={file.name}>
                            {file.name}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {file.size || "1.2 MB"} • {file.type || "Dokumen"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={`/api/files/download?path=${encodeURIComponent(file.url)}&name=${encodeURIComponent(file.name)}`}
                          download={file.name}
                          title="Unduh File"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600 transition"
                        >
                          <Download className="size-4" />
                        </a>
                        {!courseClass.isReadOnly && (
                          <button
                            type="button"
                            onClick={() => handleDeleteSharedFile(idx)}
                            title="Hapus File"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    <AttachmentMediaPreview url={file.url} name={file.name} type={file.type} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Floating Bottom-Right Action Widget */}
      <div className="fixed bottom-6 right-8 z-40 flex items-center gap-3">
        {courseClass.enrollmentMethod === "rombel" ? (
          /* Rombel Enrollment Summary Card (No Invitation Credentials Shown) */
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white/95 px-4 py-2.5 shadow-lg backdrop-blur-md">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-800">
                  Rombel:{" "}
                  <strong className="text-blue-700">
                    {courseClass.classRombelId?.name || "-"}
                  </strong>
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {studentsList.length} Siswa Terdaftar Otomatis
              </p>
            </div>
          </div>
        ) : (
          /* Class Code & Password Card for Invitation-Code Classes */
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white/95 px-4 py-2.5 shadow-lg backdrop-blur-md">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-800">
                  Kode Kelas:{" "}
                  <strong className="font-mono">{courseClass.code}</strong>
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  title="Salin Kode Kelas"
                  className="text-slate-400 hover:text-slate-700 transition"
                >
                  {copiedCode ? (
                    <Check className="size-3.5 text-green-600" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                Password: {courseClass.password || "12WkucIs20"}
              </p>
            </div>
          </div>
        )}

        {/* Speed-dial floating action menu for learning content */}
        {!courseClass.isReadOnly && (
          <div className="relative">
            {plusMenuOpen && (
              <div className="absolute right-0 bottom-16 flex flex-col gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl z-50 min-w-52 animate-in slide-in-from-bottom-2 fade-in">
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100">
                  Tambah Konten
                </div>
                <Link
                  href={`/guru/assignments/new?classId=${courseClass._id}`}
                  onClick={() => setPlusMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 transition"
                >
                  <div className="flex size-7 items-center justify-center rounded-lg bg-blue-100 text-blue-600 shrink-0">
                    <FileText className="size-4" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-900 leading-tight">Buat Tugas</p>
                    <p className="text-[10px] text-slate-400 font-normal">Penugasan materi / latihan</p>
                  </div>
                </Link>

                <Link
                  href={`/guru/quizzes/new?classId=${courseClass._id}`}
                  onClick={() => setPlusMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 transition"
                >
                  <div className="flex size-7 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600 shrink-0">
                    <HelpCircle className="size-4" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-900 leading-tight">Buat Kuis</p>
                    <p className="text-[10px] text-slate-400 font-normal">Pilihan ganda & evaluasi</p>
                  </div>
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setAddFileModalOpen(true);
                  }}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-600 transition text-left"
                >
                  <div className="flex size-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600 shrink-0">
                    <Plus className="size-4" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-900 leading-tight">Upload File / Materi</p>
                    <p className="text-[10px] text-slate-400 font-normal">Bagikan dokumen ke kelas</p>
                  </div>
                </button>
              </div>
            )}

            {/* Circular Blue "+" Button */}
            <button
              type="button"
              onClick={() => setPlusMenuOpen((prev) => !prev)}
              title="Tambah Konten Pembelajaran"
              className="flex size-12 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg transition-transform hover:scale-105 hover:bg-blue-700 active:scale-95"
            >
              <Plus className={`size-6 transition-transform duration-200 ${plusMenuOpen ? "rotate-45" : ""}`} />
            </button>
          </div>
        )}
      </div>

      {/* Modal: Tambah File */}
      {addFileModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Tambah File yang Dibagi</h3>
              <button
                onClick={() => setAddFileModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleAddSharedFile} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pilih File dari Komputer
                </label>
                <input
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setSelectedUploadFile(f);
                      if (!newFileName.trim()) setNewFileName(f.name);
                    }
                  }}
                  className="w-full rounded-xl border border-slate-200 p-2 text-xs focus:border-blue-500 focus:outline-none file:mr-2 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Tampilan File
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Modul Dasar Unity.pdf"
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>

              {!selectedUploadFile && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Atau Masukkan URL Dokumen / Drive Link
                  </label>
                  <input
                    type="url"
                    placeholder="https://drive.google.com/..."
                    value={newFileUrl}
                    onChange={(e) => setNewFileUrl(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setAddFileModalOpen(false);
                    setSelectedUploadFile(null);
                  }}
                  disabled={uploadingFile}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={uploadingFile}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  {uploadingFile ? "Mengunggah..." : "Simpan File"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
