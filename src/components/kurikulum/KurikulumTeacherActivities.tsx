"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Filter,
  FolderPlus,
  Info,
  Megaphone,
  RefreshCw,
  Search,
  Sparkles,
  UserCheck,
} from "lucide-react";

interface TeacherOption {
  id: string;
  name: string;
  nip: string;
}

interface ActivityTypeOption {
  value: string;
  label: string;
}

interface TeacherActivityRecord {
  id: string;
  source: "audit_log" | "historical_record";
  teacherId: string;
  teacherName: string;
  activityType: string;
  activityLabel: string;
  subjectId: string;
  subjectName: string;
  courseClassId: string;
  courseClassName: string;
  rombelId: string;
  rombelName: string;
  academicYear: string;
  recordType: string;
  recordId: string;
  recordTitle: string;
  description: string;
  timestamp: string;
}

interface TeacherActivitiesResponse {
  activities: TeacherActivityRecord[];
  totalFiltered: number;
  totalAll: number;
  summary: {
    total: number;
    auditLoggedCount: number;
    historicalRecordCount: number;
    distinctTeachers: number;
  };
  filters: {
    teachers: TeacherOption[];
    academicYears: string[];
    activityTypes: ActivityTypeOption[];
  };
  integrityNote: string;
}

const ACTIVITY_STYLE: Record<
  string,
  { badge: string; iconBg: string }
> = {
  create_assignment: { badge: "bg-indigo-50 text-indigo-700 border-indigo-200", iconBg: "bg-indigo-100 text-indigo-600" },
  update_assignment: { badge: "bg-sky-50 text-sky-700 border-sky-200", iconBg: "bg-sky-100 text-sky-600" },
  create_quiz: { badge: "bg-purple-50 text-purple-700 border-purple-200", iconBg: "bg-purple-100 text-purple-600" },
  update_quiz: { badge: "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200", iconBg: "bg-fuchsia-100 text-fuchsia-600" },
  upload_material: { badge: "bg-emerald-50 text-emerald-700 border-emerald-200", iconBg: "bg-emerald-100 text-emerald-600" },
  create_post: { badge: "bg-amber-50 text-amber-700 border-amber-200", iconBg: "bg-amber-100 text-amber-600" },
  grade_submission: { badge: "bg-teal-50 text-teal-700 border-teal-200", iconBg: "bg-teal-100 text-teal-600" },
  update_grade: { badge: "bg-cyan-50 text-cyan-700 border-cyan-200", iconBg: "bg-cyan-100 text-cyan-600" },
  create_class: { badge: "bg-blue-50 text-blue-700 border-blue-200", iconBg: "bg-blue-100 text-blue-600" },
  archive_class: { badge: "bg-slate-100 text-slate-700 border-slate-200", iconBg: "bg-slate-200 text-slate-600" },
};

function ActivityIcon({ type }: { type: string }) {
  if (type === "create_assignment" || type === "update_assignment") {
    return <FileText className="h-4 w-4" />;
  }
  if (type === "create_quiz" || type === "update_quiz") {
    return <Sparkles className="h-4 w-4" />;
  }
  if (type === "upload_material") {
    return <BookOpen className="h-4 w-4" />;
  }
  if (type === "create_post") {
    return <Megaphone className="h-4 w-4" />;
  }
  if (type === "grade_submission" || type === "update_grade") {
    return <ClipboardCheck className="h-4 w-4" />;
  }
  if (type === "create_class" || type === "archive_class") {
    return <FolderPlus className="h-4 w-4" />;
  }
  return <Activity className="h-4 w-4" />;
}

export function KurikulumTeacherActivities({
  apiEndpoint = "/api/kurikulum/teacher-activities",
  title = "Riwayat Aktivitas Guru",
  description = "Pemantauan log aktivitas pembelajaran dan penilaian guru tanpa mengakses konten internal ruang kelas.",
}: {
  apiEndpoint?: string;
  title?: string;
  description?: string;
} = {}) {
  const [data, setData] = useState<TeacherActivitiesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [teacherId, setTeacherId] = useState("");
  const [activityType, setActivityType] = useState("");
  const [academicYear, setAcademicYear] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [search, setSearch] = useState("");

  const fetchActivities = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (teacherId) params.set("teacherId", teacherId);
      if (activityType) params.set("activityType", activityType);
      if (academicYear) params.set("academicYear", academicYear);
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      if (search.trim()) params.set("search", search.trim());

      const res = await fetch(`${apiEndpoint}?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Gagal memuat riwayat aktivitas guru");
        return;
      }
      setData(json.data);
    } catch {
      setError("Terjadi kesalahan saat menghubungi server");
    } finally {
      setLoading(false);
    }
  }, [apiEndpoint, teacherId, activityType, academicYear, startDate, endDate, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchActivities();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchActivities]);

  const handleReset = () => {
    setTeacherId("");
    setActivityType("");
    setAcademicYear("");
    setStartDate("");
    setEndDate("");
    setSearch("");
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Activity className="h-6 w-6 text-indigo-600" />
            {title}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {description}
          </p>
        </div>

        <button
          type="button"
          onClick={fetchActivities}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Segarkan
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Total Aktivitas Ditampilkan</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {data?.summary.total ?? 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            dari {data?.totalAll ?? 0} total catatan
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Log Audit Real-time</p>
          <p className="text-2xl font-bold text-indigo-600 mt-1">
            {data?.summary.auditLoggedCount ?? 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Tercatat dari aksi guru langsung
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Catatan Historis</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">
            {data?.summary.historicalRecordCount ?? 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Dari rekaman DB yang ada
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Guru Aktif Tercatat</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">
            {data?.summary.distinctTeachers ?? 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Pada hasil filter saat ini
          </p>
        </div>
      </div>

      {/* Audit Integrity Banner */}
      <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/70 p-4 flex items-start gap-3">
        <Info className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
        <div className="text-xs text-indigo-900 leading-relaxed">
          <p className="font-semibold mb-0.5">Transparansi Sumber Riwayat &amp; Batasan Privasi Ruang Kelas</p>
          <p>
            {data?.integrityNote ||
              "Halaman ini hanya menampilkan ringkasan metadata aktivitas guru dan tidak membuka konten pengumpulan siswa, jawaban kuis, ataupun berkas kelas."}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <Filter className="h-3.5 w-3.5" />
            Filter Riwayat Aktivitas
          </div>
          {(teacherId || activityType || academicYear || startDate || endDate || search) && (
            <button
              type="button"
              onClick={handleReset}
              className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
            >
              Reset Filter
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama guru, mapel, judul..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-sm text-slate-800 focus:border-indigo-400 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={teacherId}
            onChange={(e) => setTeacherId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-400 focus:outline-none"
          >
            <option value="">Semua Guru</option>
            {(data?.filters.teachers || []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={activityType}
            onChange={(e) => setActivityType(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-400 focus:outline-none"
          >
            <option value="">Semua Jenis Aktivitas</option>
            {(data?.filters.activityTypes || []).map((at) => (
              <option key={at.value} value={at.value}>
                {at.label}
              </option>
            ))}
          </select>

          <select
            value={academicYear}
            onChange={(e) => setAcademicYear(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-400 focus:outline-none"
          >
            <option value="">Semua Tahun Ajaran</option>
            {(data?.filters.academicYears || []).map((ay) => (
              <option key={ay} value={ay}>
                {ay}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              title="Tanggal mulai"
              className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-slate-700 focus:border-indigo-400 focus:outline-none"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              title="Tanggal selesai"
              className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs text-slate-700 focus:border-indigo-400 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Activity Table / List */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {loading && !data ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Memuat riwayat aktivitas guru...
          </div>
        ) : !data || data.activities.length === 0 ? (
          <div className="p-12 text-center">
            <UserCheck className="h-10 w-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">
              Tidak ada aktivitas guru yang cocok dengan filter
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Ubah kriteria filter atau reset untuk melihat seluruh riwayat yang tersedia.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.activities.map((item) => {
              const style = ACTIVITY_STYLE[item.activityType] || {
                badge: "bg-slate-100 text-slate-700 border-slate-200",
                iconBg: "bg-slate-100 text-slate-600",
              };
              const dateObj = new Date(item.timestamp);
              const dateStr = Number.isNaN(dateObj.getTime())
                ? "-"
                : dateObj.toLocaleDateString("id-ID", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  });
              const timeStr = Number.isNaN(dateObj.getTime())
                ? ""
                : dateObj.toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                  });

              return (
                <div
                  key={item.id}
                  className="p-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${style.iconBg}`}
                    >
                      <ActivityIcon type={item.activityType} />
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {item.teacherName}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${style.badge}`}
                        >
                          {item.activityLabel}
                        </span>
                        {item.source === "audit_log" ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Log Audit
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                            Catatan Historis
                          </span>
                        )}
                      </div>

                      <p className="text-sm text-slate-700 break-words">
                        {item.description || item.recordTitle}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        {item.subjectName && (
                          <span>
                            Mapel: <strong className="text-slate-700">{item.subjectName}</strong>
                          </span>
                        )}
                        {item.rombelName && (
                          <span>
                            Rombel: <strong className="text-slate-700">{item.rombelName}</strong>
                          </span>
                        )}
                        {item.courseClassName && (
                          <span>Kelas: {item.courseClassName}</span>
                        )}
                        {item.academicYear && (
                          <span>TA: {item.academicYear}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-1 shrink-0 text-right pl-12 sm:pl-0">
                    <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      {dateStr}
                    </div>
                    {timeStr && (
                      <span className="text-[11px] text-slate-400">{timeStr} WIB</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
