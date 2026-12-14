"use client";

import { useEffect, useState } from "react";
import { Search, Users, AlertCircle, ShieldCheck } from "lucide-react";
import { Badge, Spinner, WorkspaceHeader } from "@/components/ui";

interface TeacherDirectoryItem {
  _id: string;
  name: string;
  nip: string;
  kodeGuru: string | null;
  email: string;
  subjects: string[];
  rombels: string[];
  homeroomClass: {
    _id: string;
    name: string;
    grade: string;
    academicYear: string;
  } | null;
  classes: Array<{
    _id: string;
    name: string;
    rombelName: string;
  }>;
  isActive: boolean;
  accountStatus: "Aktif" | "Belum Diaktivasi" | "Non-Aktif";
  accountStatusCode: "active" | "unactivated" | "inactive";
}

export default function KepsekTeachersPage() {
  const [teachers, setTeachers] = useState<TeacherDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch(
          `/api/kepsek/teachers?search=${encodeURIComponent(search)}`
        );
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Gagal memuat direktori guru.");
        }
        setTeachers(json.data || []);
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Gagal memuat direktori guru."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search]);

  return (
    <div className="space-y-6">
      <WorkspaceHeader
        eyebrow="Kepala Sekolah"
        title="Direktori Guru"
        description="Daftar guru aktif, mata pelajaran yang diampu, penugasan rombel/wali kelas, dan status akun secara read-only."
      />

      {/* Search Input */}
      <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-xs">
        <Search className="ml-2 size-4 text-[var(--muted)]" />
        <input
          type="text"
          placeholder="Cari guru berdasarkan nama, NIP, atau email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 bg-transparent text-xs placeholder-[var(--muted)] focus:outline-none"
        />
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex min-h-[280px] items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
          <Spinner size="lg" />
        </div>
      ) : teachers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-12 text-center text-[var(--muted)]">
          <Users className="mx-auto mb-2 size-10 opacity-40" />
          <p className="text-sm font-bold">
            Tidak ada data guru yang ditemukan.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--background)] text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                <tr>
                  <th className="px-5 py-3">Nama Guru &amp; NIP</th>
                  <th className="px-5 py-3">Email</th>
                  <th className="px-5 py-3">Mata Pelajaran</th>
                  <th className="px-5 py-3">Rombel / Kelas</th>
                  <th className="px-5 py-3">Wali Kelas</th>
                  <th className="px-5 py-3">Status Akun</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {teachers.map((teacher) => (
                  <tr key={teacher._id} className="hover:bg-[var(--background)]/50">
                    <td className="px-5 py-3.5">
                      <p className="font-bold">{teacher.name}</p>
                      <p className="text-[11px] text-[var(--muted)]">
                        NIP: {teacher.nip}
                        {teacher.kodeGuru ? ` • Kode: ${teacher.kodeGuru}` : ""}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-[var(--muted)]">
                      {teacher.email || "-"}
                    </td>
                    <td className="px-5 py-3.5">
                      {teacher.subjects.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {teacher.subjects.map((sub) => (
                            <span
                              key={sub}
                              className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700"
                            >
                              {sub}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[var(--muted)]">-</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      {teacher.rombels.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {teacher.rombels.map((r) => (
                            <span
                              key={r}
                              className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[var(--muted)]">
                          {teacher.classes.length > 0
                            ? `${teacher.classes.length} kelas mapel`
                            : "-"}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      {teacher.homeroomClass ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <ShieldCheck className="size-3" />
                          {teacher.homeroomClass.name}
                        </span>
                      ) : (
                        <span className="text-[var(--muted)]">-</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge
                        variant={
                          teacher.accountStatusCode === "active"
                            ? "green"
                            : teacher.accountStatusCode === "unactivated"
                              ? "orange"
                              : "gray"
                        }
                      >
                        {teacher.accountStatus}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
