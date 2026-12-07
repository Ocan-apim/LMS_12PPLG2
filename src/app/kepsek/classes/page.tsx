"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Eye,
  GraduationCap,
  Lock,
  RefreshCw,
  Search,
  UserCheck,
  Users,
} from "lucide-react";
import { Spinner, WorkspaceHeader } from "@/components/ui";

interface RombelItem {
  _id: string;
  name: string;
  grade: string;
  academicYear: string;
  maxCapacity: number;
  studentCount: number;
  departmentId?: { _id: string; name: string; code: string } | null;
  homeroomTeacherId?: {
    _id: string;
    name: string;
    nip?: string;
    degree?: string;
  } | null;
}

interface DeptOption {
  _id: string;
  name: string;
  code: string;
}

export default function KepsekClassesPage() {
  const [classes, setClasses] = useState<RombelItem[]>([]);
  const [departments, setDepartments] = useState<DeptOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [selectedGrade, setSelectedGrade] = useState("all");
  const [selectedDept, setSelectedDept] = useState("all");

  const loadClasses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedGrade !== "all") params.set("grade", selectedGrade);
      if (selectedDept !== "all") params.set("departmentId", selectedDept);
      if (search.trim()) params.set("search", search.trim());

      const [classRes, deptRes] = await Promise.all([
        fetch(`/api/admin/classes?${params.toString()}`, { cache: "no-store" }),
        fetch("/api/admin/departments", { cache: "no-store" }),
      ]);

      const [classJson, deptJson] = await Promise.all([
        classRes.json(),
        deptRes.json(),
      ]);

      if (!classRes.ok || !classJson.success) {
        throw new Error(classJson.message || "Gagal memuat daftar kelas");
      }

      setClasses(classJson.data || []);
      if (deptRes.ok && deptJson.success) {
        setDepartments(deptJson.data || []);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat daftar kelas rombel"
      );
    } finally {
      setLoading(false);
    }
  }, [selectedGrade, selectedDept, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadClasses();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadClasses]);

  const totalStudents = useMemo(
    () => classes.reduce((sum, c) => sum + (c.studentCount || 0), 0),
    [classes]
  );

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <WorkspaceHeader
          eyebrow="Kepala Sekolah"
          title="Inspeksi Kelas & Rombel"
          description="Tinjau seluruh rombel aktif, daftar siswa, mata pelajaran, materi, tugas, dan capaian nilai secara baca-saja."
        />
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">
            <Lock className="size-3.5" />
            Mode Inspeksi Baca-Saja
          </span>
          <button
            type="button"
            onClick={() => void loadClasses()}
            disabled={loading}
            aria-label="Segarkan daftar kelas"
            className="grid size-9.5 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-xs transition hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`size-4 ${loading ? "animate-spin text-blue-600" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Total Rombel Aktif
            </p>
            <p className="mt-1 text-3xl font-extrabold text-slate-900">
              {classes.length}
            </p>
          </div>
          <div className="grid size-11 place-items-center rounded-xl bg-blue-50 text-blue-600">
            <GraduationCap className="size-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Total Siswa Terdaftar
            </p>
            <p className="mt-1 text-3xl font-extrabold text-slate-900">
              {totalStudents}
            </p>
          </div>
          <div className="grid size-11 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
            <Users className="size-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Wali Kelas Terpasang
            </p>
            <p className="mt-1 text-3xl font-extrabold text-slate-900">
              {classes.filter((c) => Boolean(c.homeroomTeacherId)).length}
            </p>
          </div>
          <div className="grid size-11 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
            <UserCheck className="size-5" />
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama kelas rombel (mis. XI PPLG 2)..."
            className="w-full rounded-xl border border-slate-200 py-2.5 pl-10 pr-4 text-xs text-slate-800 placeholder-slate-400 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter Tingkat Kelas"
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500"
          >
            <option value="all">Semua Tingkat</option>
            <option value="10">Kelas 10 (X)</option>
            <option value="11">Kelas 11 (XI)</option>
            <option value="12">Kelas 12 (XII)</option>
          </select>

          <select
            aria-label="Filter Jurusan"
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500"
          >
            <option value="all">Semua Jurusan</option>
            {departments.map((d) => (
              <option key={d._id} value={d._id}>
                {d.code} — {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
        >
          <AlertCircle className="size-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Rombel List */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading ? (
          <div className="flex min-h-[260px] items-center justify-center">
            <Spinner size="lg" />
          </div>
        ) : classes.length === 0 ? (
          <div className="py-14 text-center text-xs text-slate-500">
            <GraduationCap className="mx-auto mb-2 size-9 text-slate-300" />
            <p className="font-semibold text-slate-700">
              Tidak ada kelas rombel yang sesuai filter.
            </p>
          </div>
        ) : (
          <div
            role="region"
            aria-label="Daftar rombel untuk inspeksi kepala sekolah"
            tabIndex={0}
            className="overflow-x-auto"
          >
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th scope="col" className="px-5 py-3.5">
                    Rombel &amp; Jurusan
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Wali Kelas
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-center">
                    Siswa
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Tahun Ajaran
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classes.map((cls) => (
                  <tr key={cls._id} className="transition hover:bg-blue-50/30">
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-slate-900">{cls.name}</div>
                      <div className="text-[11px] text-slate-500">
                        Tingkat {cls.grade} •{" "}
                        {cls.departmentId?.code || "Umum"}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {cls.homeroomTeacherId ? (
                        <div>
                          <div className="font-semibold text-slate-900">
                            {cls.homeroomTeacherId.name}
                            {cls.homeroomTeacherId.degree
                              ? `, ${cls.homeroomTeacherId.degree}`
                              : ""}
                          </div>
                          {cls.homeroomTeacherId.nip && (
                            <div className="font-mono text-[11px] text-slate-400">
                              NIP: {cls.homeroomTeacherId.nip}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">
                          Belum ditetapkan
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="inline-flex rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-800">
                        {cls.studentCount} / {cls.maxCapacity}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {cls.academicYear}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        href={`/kepsek/classes/${cls._id}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-600 hover:text-white"
                      >
                        <Eye className="size-3.5" />
                        Inspeksi Kelas
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
