"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  ArrowUpDown,
  MoreVertical,
  ArrowRight,
  Trash2,
  AlertCircle,
  Archive,
  BookOpen,
  Lock,
} from "lucide-react";
import { Spinner } from "@/components/ui";

interface CourseClassItem {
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
  studentCount: number;
  assignmentCount: number;
  quizCount?: number;
  isArchived?: boolean;
  archivedAt?: string | null;
}

interface RecentSubItem {
  _id: string;
  studentId?: { _id: string; name: string };
  assignmentId?: { _id: string; title: string };
  submittedAt: string;
  status: string;
}

export default function GuruClassesPage() {
  const [classes, setClasses] = useState<CourseClassItem[]>([]);
  const [archivedClasses, setArchivedClasses] = useState<CourseClassItem[]>([]);
  const [activeTab, setActiveTab] = useState<"active" | "archived">("active");
  const [recentSubmissions, setRecentSubmissions] = useState<RecentSubItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [classRes, archRes, subRes] = await Promise.all([
        fetch("/api/guru/classes"),
        fetch("/api/guru/classes?status=archived"),
        fetch("/api/guru/submissions"),
      ]);
      const [classJson, archJson, subJson] = await Promise.all([
        classRes.json(),
        archRes.json(),
        subRes.json(),
      ]);

      if (classJson.success) {
        setClasses(classJson.data);
      } else {
        setError(classJson.message || "Gagal memuat kelas");
      }

      if (archJson.success && Array.isArray(archJson.data)) {
        setArchivedClasses(archJson.data);
      }

      if (subJson.success) {
        setRecentSubmissions(subJson.data.slice(0, 3));
      }
    } catch {
      setError("Terjadi kesalahan jaringan saat memuat kelas");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [classRes, archRes, subRes] = await Promise.all([
          fetch("/api/guru/classes"),
          fetch("/api/guru/classes?status=archived"),
          fetch("/api/guru/submissions"),
        ]);
        const [classJson, archJson, subJson] = await Promise.all([
          classRes.json(),
          archRes.json(),
          subRes.json(),
        ]);
        if (!active) return;

        if (classJson.success) {
          setClasses(classJson.data);
        } else {
          setError(classJson.message || "Gagal memuat kelas");
        }

        if (archJson.success && Array.isArray(archJson.data)) {
          setArchivedClasses(archJson.data);
        }

        if (subJson.success) {
          setRecentSubmissions(subJson.data.slice(0, 3));
        }
      } catch {
        if (active) setError("Terjadi kesalahan jaringan saat memuat kelas");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const [sortBy, setSortBy] = useState<
    "name-asc" | "name-desc" | "students" | "assignments"
  >("name-asc");
  const [sortDropdownOpen, setSortDropdownOpen] = useState(false);
  const [cardMenuOpenId, setCardMenuOpenId] = useState<string | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [deleteTargetClass, setDeleteTargetClass] =
    useState<CourseClassItem | null>(null);
  const [deletingClass, setDeletingClass] = useState(false);

  async function handleDeleteClassConfirm() {
    if (!deleteTargetClass) return;
    setDeletingClass(true);
    try {
      const res = await fetch(`/api/guru/classes/${deleteTargetClass._id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || "Gagal menghapus kelas");
        return;
      }
      await loadData();
      setDeleteTargetClass(null);
    } catch {
      alert("Terjadi kesalahan jaringan saat menghapus kelas");
    } finally {
      setDeletingClass(false);
    }
  }

  const displayedList = activeTab === "active" ? classes : archivedClasses;

  // Sorting
  const sortedClasses = [...displayedList].sort((a, b) => {
    if (sortBy === "name-asc") return a.name.localeCompare(b.name);
    if (sortBy === "name-desc") return b.name.localeCompare(a.name);
    if (sortBy === "students")
      return (b.studentCount || 0) - (a.studentCount || 0);
    if (sortBy === "assignments")
      return (b.assignmentCount || 0) - (a.assignmentCount || 0);
    return 0;
  });

  function handleCopyClassCode(cId: string, code: string) {
    navigator.clipboard.writeText(code);
    setCopiedCodeId(cId);
    setTimeout(() => setCopiedCodeId(null), 2000);
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl p-8 text-center bg-white rounded-2xl border border-rose-200 shadow-xs my-12">
        <h3 className="text-base font-bold text-slate-900">
          Gagal Memuat Kelas
        </h3>
        <p className="text-xs text-rose-600 mt-1">{error}</p>
        <button
          onClick={loadData}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition"
        >
          Coba Lagi
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-20 max-w-7xl mx-auto">
      {/* Top Header matching Screenshot 1 Left */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Kelas Aktif</h1>
          <p className="text-xs text-slate-500">
            Kelola jadwal Learnix, kelas aktif, dan riwayat kelas arsip Anda.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/guru/classes/new">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition"
            >
              <Plus className="size-3.5 text-slate-500" />
              <span>Buat Baru</span>
            </button>
          </Link>

          {/* Interactive Sort Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setSortDropdownOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition"
            >
              <ArrowUpDown className="size-3.5 text-slate-500" />
              <span>Urutkan</span>
            </button>

            {sortDropdownOpen && (
              <div className="absolute right-0 top-full mt-2 w-48 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl z-50 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSortBy("name-asc");
                    setSortDropdownOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl transition ${
                    sortBy === "name-asc"
                      ? "bg-blue-50 font-bold text-blue-600"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Nama (A - Z)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSortBy("name-desc");
                    setSortDropdownOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl transition ${
                    sortBy === "name-desc"
                      ? "bg-blue-50 font-bold text-blue-600"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Nama (Z - A)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSortBy("students");
                    setSortDropdownOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl transition ${
                    sortBy === "students"
                      ? "bg-blue-50 font-bold text-blue-600"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Siswa Terbanyak
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSortBy("assignments");
                    setSortDropdownOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl transition ${
                    sortBy === "assignments"
                      ? "bg-blue-50 font-bold text-blue-600"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Tugas Terbanyak
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* View Switcher Tabs: Kelas Aktif vs Kelas Arsip (PART 4 — Guru Historical Access) */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("active")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
            activeTab === "active"
              ? "bg-[#0066FF] text-white shadow-xs"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <BookOpen className="size-3.5" />
          <span>Kelas Aktif ({classes.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("archived")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
            activeTab === "archived"
              ? "bg-slate-800 text-white shadow-xs"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Archive className="size-3.5" />
          <span>Kelas Arsip ({archivedClasses.length})</span>
        </button>
      </div>

      {/* Class Cards Grid matching Figma Page 2 Top (3-column responsive) */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {sortedClasses.length === 0 ? (
          <div className="col-span-full py-16 text-center text-slate-500 bg-white rounded-2xl border border-dashed border-slate-200 p-8 shadow-xs">
            <h4 className="text-base font-semibold text-slate-800">
              {activeTab === "active"
                ? "Belum ada kelas aktif."
                : "Belum ada kelas yang diarsipkan."}
            </h4>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              {activeTab === "active"
                ? "Anda belum membuat kelas pembelajaran aktif. Buat kelas baru untuk memulai pembelajaran."
                : "Kelas Mapel yang telah diarsipkan beserta riwayat akademiknya akan muncul di sini dalam mode baca-saja."}
            </p>
            {activeTab === "active" && (
              <Link
                href="/guru/classes/new"
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition"
              >
                <Plus className="size-3.5" /> Buat Kelas Baru
              </Link>
            )}
          </div>
        ) : (
          sortedClasses.map((item) => {
            const isArchivedItem = activeTab === "archived" || item.isArchived;

            return (
              <div
                key={item._id}
                className={`group relative overflow-hidden rounded-2xl border bg-white shadow-xs transition hover:shadow-md ${
                  isArchivedItem
                    ? "border-slate-300 hover:border-slate-400"
                    : "border-slate-200 hover:border-blue-400"
                }`}
              >
                {/* Top Header Banner with enrollment badge & 3-dots menu */}
                <div
                  className={`relative h-28 p-3 ${
                    isArchivedItem
                      ? "bg-gradient-to-r from-slate-700 to-slate-800"
                      : "bg-[#0066FF]"
                  }`}
                >
                  <div className="flex items-start justify-between flex-wrap gap-1.5 pr-6">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-white/20 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-xs">
                      Rombel: {item.classRombelId?.name || item.name}
                    </span>
                    {item.subjectId?.name && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-white/20 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-xs">
                        {item.subjectId.name}
                      </span>
                    )}
                    {isArchivedItem ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400/25 px-2.5 py-1 text-[10px] font-bold text-amber-100 backdrop-blur-xs">
                        <Lock className="size-3" />
                        Arsip (Baca-Saja)
                      </span>
                    ) : (
                      item.code && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-xs">
                          Kode: {item.code}
                        </span>
                      )
                    )}
                  </div>

                  {!isArchivedItem && (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() =>
                          setCardMenuOpenId((prev) =>
                            prev === item._id ? null : item._id
                          )
                        }
                        className="absolute right-0 -top-6 text-white/80 hover:text-white p-1 rounded-md hover:bg-white/10 transition"
                      >
                        <MoreVertical className="size-4" />
                      </button>

                      {cardMenuOpenId === item._id && (
                        <div className="absolute right-0 top-0 w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-50 text-xs text-slate-800 animate-in fade-in">
                          <Link
                            href={`/guru/classes/${item._id}`}
                            className="block px-3 py-1.5 rounded-lg hover:bg-slate-50 font-medium text-slate-700"
                          >
                            Buka Kelas
                          </Link>
                          <Link
                            href={`/guru/assignments/new?classId=${item._id}`}
                            className="block px-3 py-1.5 rounded-lg hover:bg-slate-50 font-medium text-slate-700"
                          >
                            Buat Tugas
                          </Link>
                          {item.code && (
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyClassCode(item._id, item.code)
                              }
                              className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-50 font-medium text-slate-700"
                            >
                              {copiedCodeId === item._id
                                ? "Kode Tersalin!"
                                : "Salin Kode Kelas"}
                            </button>
                          )}
                          <div className="border-t border-slate-100 my-1"></div>
                          <button
                            type="button"
                            onClick={() => {
                              setCardMenuOpenId(null);
                              setDeleteTargetClass(item);
                            }}
                            className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-red-50 font-medium text-red-600 flex items-center gap-1.5"
                          >
                            <Trash2 className="size-3.5" />
                            Arsipkan / Hapus
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Bottom Card Content */}
                <div className="p-5 space-y-4">
                  <div>
                    <Link
                      href={`/guru/classes/${item._id}`}
                      className="text-base font-bold text-slate-900 hover:text-blue-600 transition"
                    >
                      {item.name}
                    </Link>
                    {item.subjectId?.name && (
                      <p className="text-xs font-semibold text-blue-600 mt-0.5">
                        Mata Pelajaran: {item.subjectId.name} ({item.subjectId.code})
                      </p>
                    )}
                    <p className="text-xs text-slate-500 mt-0.5">
                      Rombel (Permanen):{" "}
                      <strong>
                        {item.classRombelId?.name || "Belum Ditetapkan"}
                      </strong>{" "}
                      &bull; {item.studentCount || 0} Siswa Terdaftar
                    </p>
                    {isArchivedItem && item.archivedAt && (
                      <p className="text-[11px] text-slate-400 mt-1">
                        Diarsipkan:{" "}
                        {new Date(item.archivedAt).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </p>
                    )}
                  </div>

                  {/* Bottom row: Avatar stack on left, "Lihat Daftar Siswa ->" on right */}
                  <div className="flex items-center justify-between pt-2">
                    <div className="flex items-center -space-x-2">
                      <div className="size-7 rounded-full border-2 border-[var(--surface)] bg-amber-400 flex items-center justify-center text-[10px] font-bold text-[#78350f]">
                        S1
                      </div>
                      <div className="size-7 rounded-full border-2 border-[var(--surface)] bg-purple-400 flex items-center justify-center text-[10px] font-bold text-white">
                        S2
                      </div>
                      <div className="size-7 rounded-full border-2 border-[var(--surface)] bg-blue-400 flex items-center justify-center text-[10px] font-bold text-white">
                        S3
                      </div>
                      <div className="flex size-7 items-center justify-center rounded-full border-2 border-[var(--surface)] bg-slate-100 text-[9px] font-bold text-slate-600">
                        +{item.studentCount || 0}
                      </div>
                    </div>

                    <Link
                      href={`/guru/classes/${item._id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 transition"
                    >
                      <span>
                        {isArchivedItem
                          ? "Lihat Riwayat Kelas"
                          : "Lihat Daftar Siswa"}
                      </span>
                      <ArrowRight className="size-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Widget: Pengiriman Siswa Terbaru */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Pengiriman Siswa Terbaru
          </h3>
          <Link
            href="/guru/grades"
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 transition"
          >
            Lihat Semua
          </Link>
        </div>

        <div className="space-y-3">
          {recentSubmissions.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
              Belum ada pengumpulan tugas.
            </div>
          ) : (
            recentSubmissions.map((sub) => (
              <div
                key={sub._id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/50 p-3 hover:bg-slate-50 transition"
              >
                <div className="flex items-center gap-3">
                  <div className="size-8 rounded-full bg-blue-100 flex items-center justify-center text-xs font-bold text-blue-700">
                    {sub.studentId?.name?.charAt(0) || "S"}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {sub.studentId?.name || "Siswa"}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Mengirimkan: {sub.assignmentId?.title || "Tugas"}
                    </p>
                  </div>
                </div>
                <Link
                  href="/guru/grades"
                  className="rounded-lg bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-100 transition"
                >
                  Kirimkan Nilai
                </Link>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Delete / Archive Class Confirmation Modal */}
      {deleteTargetClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="relative w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-2xl bg-red-100 text-red-600">
                <AlertCircle className="size-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Yakin ingin mengarsipkan / menghapus kelas?
                </h3>
                <p className="text-xs text-slate-500 line-clamp-1">
                  {deleteTargetClass.name}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              Apabila kelas ini telah memiliki riwayat nilai atau pengumpulan
              tugas siswa, kelas akan dipindahkan ke <strong>Kelas Arsip</strong>{" "}
              agar seluruh riwayat akademik tetap terlindungi.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={deletingClass}
                onClick={() => setDeleteTargetClass(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingClass}
                onClick={handleDeleteClassConfirm}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingClass ? "Memproses..." : "Lanjutkan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
