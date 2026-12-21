"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Users,
  Clock,
  ArrowRight,
} from "lucide-react";
import { Spinner } from "@/components/ui";

interface DashboardData {
  teacherName: string;
  activeClasses: Array<{
    _id: string;
    name: string;
    code: string;
    enrollmentMethod?: "rombel" | "invitation";
    rombelName?: string | null;
    grade: string;
    walasName?: string;
    location?: string;
    studentCount: number;
    bannerColor: string;
  }>;
  totalClasses: number;
  totalAssignments: number;
  gradingStats: {
    percentage: number;
    gradedCount: number;
    pendingCount: number;
  };
  recentSubmissions: Array<{
    _id: string;
    submissionType?: "kuis" | "tugas";
    isQuiz?: boolean;
    title?: string;
    studentId?: { _id: string; name: string; nisn?: string } | null;
    assignmentId?: { _id: string; title: string; courseClassId?: string | null } | null;
    quizId?: { _id: string; title: string; courseClassId?: string | null } | null;
    courseClassId?: string | null;
    courseClassName?: string;
    rombelName?: string | null;
    status: string;
    gradingStatus?: "not_started" | "pending_manual" | "completed" | "invalid_max_score";
    isPendingManual?: boolean;
    isFinalGraded?: boolean;
    hasEssayQuestions?: boolean;
    gradingStatusLabel?: string;
    submittedAt: string;
    score?: number | null;
    targetId?: string | null;
    gradingUrl?: string | null;
  }>;
}

export default function GuruDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/guru/dashboard", { cache: "no-store" });
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      } else {
        setError(json.message || "Gagal memuat dashboard");
      }
    } catch {
      setError("Terjadi kesalahan jaringan saat memuat dashboard");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/guru/dashboard", { cache: "no-store" });
        const json = await res.json();
        if (!active) return;
        if (json.success) {
          setData(json.data);
        } else {
          setError(json.message || "Gagal memuat dashboard");
        }
      } catch {
        if (active)
          setError("Terjadi kesalahan jaringan saat memuat dashboard");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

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
        <div className="mx-auto size-12 rounded-full bg-rose-50 flex items-center justify-center text-rose-600 mb-3">
          <Clock className="size-6" />
        </div>
        <h3 className="text-base font-bold text-slate-900">Gagal Memuat Dashboard</h3>
        <p className="text-xs text-rose-600 mt-1">{error}</p>
        <button
          onClick={loadDashboard}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition"
        >
          Coba Lagi
        </button>
      </div>
    );
  }

  const { teacherName, activeClasses, gradingStats, recentSubmissions } = data || {
    teacherName: "Guru",
    activeClasses: [],
    gradingStats: { percentage: 0, gradedCount: 0, pendingCount: 0 },
    recentSubmissions: [],
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Greeting Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Selamat Pagi, {teacherName}
          </h1>
          <p className="text-xs text-slate-500">
            Inilah yang terjadi di Learnix hari ini. Pantau aktivitas belajar dan submisi siswa.
          </p>
        </div>
      </div>

      {/* Hero Banner: Buat Kelas Baru matching Figma Page 1 Top */}
      <div className="relative overflow-hidden rounded-2xl bg-[#0066FF] p-8 text-white shadow-md">
        <div className="relative z-10 max-w-xl space-y-3">
          <h2 className="text-2xl font-bold">Buat Kelas Baru</h2>
          <p className="text-xs text-blue-100 leading-relaxed">
            Mulai pembelajaran semester baru dengan membuat kelas mapel. Siswa dapat bergabung menggunakan kode kelas yang di-generate otomatis oleh sistem.
          </p>
          <div className="pt-2">
            <Link
              href="/guru/classes/new"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-bold text-[#0066FF] shadow-sm hover:bg-blue-50 transition"
            >
              <Plus className="size-4 text-[#0066FF]" />
              Kelas Baru
            </Link>
          </div>
        </div>

        {/* Decorative background shape */}
        <div className="absolute -right-8 -bottom-16 size-72 rounded-full bg-white/10 blur-2xl pointer-events-none" />
      </div>

      {/* Main Two Columns matching Figma Page 1 Top */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left 2 Columns: Kelas Aktif & Pengiriman Terbaru */}
        <div className="lg:col-span-2 space-y-6">
          {/* Kelas Aktif */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900 text-base">Kelas Aktif</h3>
              <Link
                href="/guru/classes"
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
              >
                Lihat Semua <ArrowRight className="size-3" />
              </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {activeClasses.length === 0 ? (
                <div className="col-span-full py-8 text-center bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
                  <p className="text-sm font-medium text-slate-600">Belum ada kelas.</p>
                  <Link
                    href="/guru/classes/new"
                    className="mt-2 inline-flex items-center gap-1.5 text-xs text-blue-600 font-semibold hover:underline"
                  >
                    <Plus className="size-3.5" /> Buat Kelas Baru
                  </Link>
                </div>
              ) : (
                activeClasses.slice(0, 4).map((c) => (
                  <Link
                    key={c._id}
                    href={`/guru/classes/${c._id}`}
                    className="group rounded-xl border border-slate-200 bg-white p-4 transition hover:border-blue-500 hover:shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-slate-900 text-sm group-hover:text-blue-600 transition">
                        {c.name || c.grade}
                      </h4>
                      {c.enrollmentMethod === "rombel" ? (
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                          Rombel: {c.rombelName || c.grade}
                        </span>
                      ) : (
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                          {c.code}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Gedung D • {c.walasName || c.grade}
                    </p>

                    <div className="mt-4 flex items-center gap-1.5 text-xs text-slate-500">
                      <Users className="size-3.5 text-slate-400" />
                      <span>{c.studentCount} Siswa</span>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>

          {/* Pengiriman Terbaru (Recent Submissions) with red badge "12 Tertunda" */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-900 text-base">Pengiriman Terbaru</h3>
                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 border border-rose-200">
                  {gradingStats.pendingCount} Tertunda
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 font-semibold text-[11px]">
                    <th className="pb-3 px-3 font-medium">Siswa</th>
                    <th className="pb-3 px-3 font-medium">Tugas / Kuis</th>
                    <th className="pb-3 px-3 font-medium">Kelas Mapel</th>
                    <th className="pb-3 px-3 font-medium">Dikirim</th>
                    <th className="pb-3 px-3 font-medium">Status</th>
                    <th className="pb-3 px-3 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentSubmissions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        Belum ada pengumpulan tugas atau kuis.
                      </td>
                    </tr>
                  ) : (
                    recentSubmissions.map((sub) => {
                      const studentName = sub.studentId?.name || "Siswa";
                      const isQuiz = Boolean(sub.isQuiz || sub.submissionType === "kuis" || sub.quizId);
                      const title =
                        sub.title ||
                        (isQuiz ? sub.quizId?.title || sub.assignmentId?.title : sub.assignmentId?.title || sub.quizId?.title) ||
                        (isQuiz ? "Kuis" : "Tugas");
                      const courseClassName = sub.courseClassName || "-";
                      const showRombelSub =
                        Boolean(sub.rombelName) &&
                        !courseClassName.toLowerCase().includes((sub.rombelName || "").toLowerCase());
                      const isPendingEssay =
                        Boolean(sub.isPendingManual) ||
                        sub.gradingStatus === "pending_manual";
                      const isGraded = !isPendingEssay && sub.status === "graded";
                      const gradingHref =
                        sub.gradingUrl ||
                        (sub.targetId
                          ? `/guru/assignments/${sub.targetId}/submissions`
                          : sub.assignmentId?._id
                            ? `/guru/assignments/${sub.assignmentId._id}/submissions`
                            : "/guru/grades");

                      return (
                        <tr key={sub._id} className="hover:bg-slate-50 transition">
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2.5">
                              <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700 text-[10px]">
                                {studentName.substring(0, 2).toUpperCase() || "SW"}
                              </div>
                              <span className="font-medium text-slate-800 whitespace-nowrap">
                                {studentName}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-700 max-w-[200px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                  isQuiz
                                    ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                    : "bg-slate-100 text-slate-600"
                                }`}
                              >
                                {isQuiz ? "Kuis" : "Tugas"}
                              </span>
                              <span className="truncate font-medium" title={title}>
                                {title}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-600 max-w-[160px]">
                            <div className="truncate font-medium text-slate-700" title={courseClassName}>
                              {courseClassName}
                            </div>
                            {showRombelSub && (
                              <div className="truncate text-[10px] text-slate-400">
                                {sub.rombelName}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                            {new Date(sub.submittedAt).toLocaleDateString("id-ID", {
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {isPendingEssay ? (
                              <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-700 border border-amber-200">
                                Menunggu Penilaian Essay
                              </span>
                            ) : isGraded ? (
                              <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                                {sub.score !== null && sub.score !== undefined
                                  ? `Dinilai (${sub.score})`
                                  : "Dinilai"}
                              </span>
                            ) : sub.status === "late" ? (
                              <span className="inline-flex rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-semibold text-rose-700 border border-rose-200">
                                Terlambat
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-700 border border-amber-200">
                                Tertunda
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <Link
                              href={gradingHref}
                              className="inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50 transition"
                            >
                              {isPendingEssay ? "Nilai Essay" : isGraded ? "Lihat" : "Nilai"}
                            </Link>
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

        {/* Right 1 Column: Status Penilaian Gauge matching Figma Page 1 Top */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs text-center">
            <div className="flex items-center justify-between mb-6">
              <h3 className="font-bold text-slate-900 text-sm">Status Penilaian</h3>
              <span className="text-slate-400 hover:text-slate-600 cursor-pointer">•••</span>
            </div>

            {/* Circular Gauge */}
            <div className="relative mx-auto flex size-40 items-center justify-center">
              <svg className="size-full -rotate-90" viewBox="0 0 36 36">
                <path
                  className="text-slate-100"
                  strokeWidth="3.5"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                <path
                  className="text-[#0066FF] transition-all duration-1000 ease-out"
                  strokeDasharray={`${gradingStats.percentage ?? 0}, 100`}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
              </svg>
              <div className="absolute flex flex-col items-center">
                <span className="text-3xl font-extrabold text-slate-900">
                  {gradingStats.percentage ?? 0}%
                </span>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                  SELESAI
                </span>
              </div>
            </div>

            {/* Numbers breakdown */}
            <div className="mt-8 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
              <div className="rounded-xl bg-slate-50/80 p-3 text-center border border-slate-100">
                <div className="text-[10px] font-semibold text-slate-400">Dinilai</div>
                <div className="text-xl font-bold text-slate-900 mt-1">{gradingStats.gradedCount ?? 0}</div>
              </div>
              <div className="rounded-xl bg-slate-50/80 p-3 text-center border border-slate-100">
                <div className="text-[10px] font-semibold text-slate-400">Sisa</div>
                <div className="text-xl font-bold text-slate-900 mt-1">{gradingStats.pendingCount ?? 0}</div>
              </div>
            </div>

            <div className="mt-5">
              <Link
                href="/guru/grades"
                className="block w-full rounded-xl bg-slate-900 py-3 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-xs text-center"
              >
                Buka Menu Penilaian
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
