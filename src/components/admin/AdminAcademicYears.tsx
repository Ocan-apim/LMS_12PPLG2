"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Plus,
  Trash2,
  Edit2,
  AlertCircle,
  X,
  ChevronRight,
  Archive,
  Clock,
  Layers,
  Info,
} from "lucide-react";
import { Button, Spinner } from "@/components/ui";

interface AcademicYearItem {
  _id: string;
  name: string;
  semester: "Ganjil" | "Genap";
  isActive: boolean;
  status?: "Persiapan" | "Aktif" | "Arsip";
  enrollmentCount?: number;
  homeroomCount?: number;
  courseClassCount?: number;
  startDate?: string;
  endDate?: string;
}

function isPastAcademicYear(y: AcademicYearItem): boolean {
  if (y.isActive) return false;

  const now = new Date();
  const currentRealYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentRealAcademicStartYear =
    currentMonth >= 7 ? currentRealYear : currentRealYear - 1;
  const minAllowableStartYear = Math.min(currentRealAcademicStartYear, 2025);

  const targetStartYear = parseInt(y.name.match(/\d{4}/)?.[0] || "0", 10);
  if (targetStartYear > 0 && targetStartYear < minAllowableStartYear) {
    return true;
  }

  return false;
}

export function AdminAcademicYears() {
  const [years, setYears] = useState<AcademicYearItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Year Modal (Create & Edit)
  const [isYearModalOpen, setIsYearModalOpen] = useState(false);
  const [editingYear, setEditingYear] = useState<AcademicYearItem | null>(null);
  const [newYearName, setNewYearName] = useState("2026/2027");
  const [newSemester, setNewSemester] = useState<"Ganjil" | "Genap">("Ganjil");
  const [newStatus, setNewStatus] = useState<"Persiapan" | "Arsip">("Persiapan");
  const [submittingYear, setSubmittingYear] = useState(false);
  const [yearError, setYearError] = useState("");

  function handleOpenCreateYear() {
    setEditingYear(null);
    setNewYearName("2026/2027");
    setNewSemester("Ganjil");
    setNewStatus("Persiapan");
    setYearError("");
    setIsYearModalOpen(true);
  }

  function handleOpenEditYear(y: AcademicYearItem) {
    setEditingYear(y);
    setNewYearName(y.name);
    setNewSemester(y.semester);
    setNewStatus(y.status === "Arsip" ? "Arsip" : "Persiapan");
    setYearError("");
    setIsYearModalOpen(true);
  }

  async function loadData() {
    setLoading(true);
    try {
      const yearRes = await fetch("/api/admin/academic-years");
      const yearJson = await yearRes.json();
      if (yearJson.success) setYears(yearJson.data || []);
    } catch (err) {
      console.error("Gagal memuat data tahun ajaran:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const yearRes = await fetch("/api/admin/academic-years");
        const yearJson = await yearRes.json();
        if (cancelled) return;
        if (yearJson.success) setYears(yearJson.data || []);
      } catch (err) {
        console.error("Gagal memuat data tahun ajaran:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleActivateYear(id: string) {
    try {
      const res = await fetch(`/api/admin/academic-years/${id}/activate`, {
        method: "PATCH",
      });
      const json = await res.json();
      if (json.success) {
        loadData();
      } else {
        alert(json.message || "Gagal mengaktifkan tahun ajaran");
      }
    } catch {
      alert("Terjadi kesalahan sistem");
    }
  }

  async function handleDeleteYear(y: AcademicYearItem) {
    if (
      !confirm(
        `Hapus tahun ajaran ${y.name} (Semester ${y.semester})? Tindakan ini tidak akan menghapus data kelas atau nilai yang sudah ada.`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/academic-years/${y._id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (json.success) {
        loadData();
      } else {
        alert(json.message || "Gagal menghapus tahun ajaran");
      }
    } catch {
      alert("Terjadi kesalahan sistem");
    }
  }

  async function handleSaveYear(e: React.FormEvent) {
    e.preventDefault();
    setYearError("");
    setSubmittingYear(true);

    try {
      const url = editingYear
        ? `/api/admin/academic-years/${editingYear._id}`
        : "/api/admin/academic-years";
      const method = editingYear ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newYearName.trim(),
          semester: newSemester,
          status: editingYear?.isActive ? "Aktif" : newStatus,
          ...(editingYear ? {} : { isActive: false }),
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setYearError(json.message || "Gagal menyimpan tahun ajaran");
      } else {
        setIsYearModalOpen(false);
        setEditingYear(null);
        loadData();
      }
    } catch {
      setYearError("Terjadi kesalahan sistem");
    } finally {
      setSubmittingYear(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <span>Portal Admin</span>
            <ChevronRight className="size-3 text-slate-400" />
            <span className="text-blue-600 font-bold">Tahun Ajaran</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Tahun Ajaran & Semester
          </h1>
          <p className="text-sm text-slate-500">
            Kelola periode tahun ajaran dan semester berjalan di Learnix LMS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/academic-years/preparation"
            className="inline-flex items-center gap-2 rounded-[7px] border border-[var(--border)] bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <Layers className="size-4 text-blue-600" />
            <span>Persiapan Tahun Ajaran</span>
          </Link>
          <Button
            onClick={handleOpenCreateYear}
            className="bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-xs"
            leftIcon={<Plus className="size-4" />}
          >
            Tambah Tahun Ajaran
          </Button>
        </div>
      </div>

      <div className="notice-info flex items-start gap-3 rounded-xl border p-4 text-xs">
        <Info className="notice-icon mt-0.5 size-4 shrink-0" />
        <div className="space-y-0.5 leading-relaxed">
          <p className="notice-title font-semibold">
            Pemisahan Aktivasi Tahun Ajaran &amp; Proses Tahunan
          </p>
          <p className="notice-text">
            Mengaktifkan tahun ajaran tidak akan memindahkan siswa, mengubah Wali Kelas, mereset penugasan guru mapel, atau membuat Kelas Mapel secara otomatis. Gunakan menu <strong>Persiapan Tahun Ajaran</strong> untuk mengelola kenaikan kelas, kelulusan, Wali Kelas, dan kontinuitas guru mapel secara terpisah.
          </p>
        </div>
      </div>

      {/* Section Header */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3 text-sm font-semibold text-blue-600">
        <Calendar className="size-4" />
        <span>Tahun Ajaran & Semester</span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
          {years.length}
        </span>
      </div>

      {/* Years & Semesters Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="py-3.5 px-6">Tahun Ajaran</th>
              <th className="py-3.5 px-6">Semester</th>
              <th className="py-3.5 px-6">Status</th>
              <th className="py-3.5 px-6">Data Akademik</th>
              <th className="py-3.5 px-6 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {loading ? (
              <tr>
                <td colSpan={5} className="py-12 text-center text-slate-400">
                  <Spinner size="md" />
                  <span className="ml-2">Memuat tahun ajaran...</span>
                </td>
              </tr>
            ) : years.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-12 text-center text-slate-500">
                  Belum ada data tahun ajaran.
                </td>
              </tr>
            ) : (
              years.map((y) => (
                <tr key={y._id} className="hover:bg-slate-50/80 transition">
                  <td className="py-4 px-6 font-semibold text-slate-900">
                    {y.name}
                  </td>
                  <td className="py-4 px-6 text-slate-700">
                    Semester {y.semester}
                  </td>
                  <td className="py-4 px-6">
                    {y.isActive || y.status === "Aktif" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">
                        <CheckCircle2 className="size-3.5" /> Aktif
                      </span>
                    ) : y.status === "Persiapan" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-700">
                        <Clock className="size-3.5" /> Persiapan
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                        <Archive className="size-3.5" /> Arsip
                      </span>
                    )}
                  </td>
                  <td className="py-4 px-6 text-xs text-slate-500">
                    <span>{y.enrollmentCount ?? 0} penempatan siswa</span>
                    <span className="mx-1.5">•</span>
                    <span>{y.homeroomCount ?? 0} Wali Kelas</span>
                    <span className="mx-1.5">•</span>
                    <span>{y.courseClassCount ?? 0} Kelas Mapel</span>
                  </td>
                  <td className="py-4 px-6 text-right">
                    <div className="flex items-center justify-end gap-2">
                      {y.isActive ? (
                        <span className="text-xs text-emerald-600 font-semibold">
                          Sedang Berjalan
                        </span>
                      ) : isPastAcademicYear(y) ? (
                        <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-400 italic">
                          Periode Lampau
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleActivateYear(y._id)}
                          className="hover:border-emerald-500 hover:text-emerald-700"
                        >
                          Jadikan Aktif
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenEditYear(y)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600 transition"
                        title="Edit Tahun Ajaran"
                      >
                        <Edit2 className="size-4" />
                      </button>
                      {!y.isActive && (
                        <button
                          type="button"
                          onClick={() => handleDeleteYear(y)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                          title="Hapus Tahun Ajaran"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Tambah / Edit Tahun Ajaran */}
      {isYearModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900">
                {editingYear ? "Edit Tahun Ajaran" : "Tambah Tahun Ajaran Baru"}
              </h3>
              <button
                type="button"
                onClick={() => setIsYearModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSaveYear} className="mt-4 space-y-4">
              {yearError && (
                <div className="flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{yearError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Periode Tahun Ajaran
                </label>
                <input
                  type="text"
                  value={newYearName}
                  onChange={(e) => setNewYearName(e.target.value)}
                  placeholder="Contoh: 2025/2026"
                  required
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Semester
                </label>
                <select
                  value={newSemester}
                  onChange={(e) =>
                    setNewSemester(e.target.value as "Ganjil" | "Genap")
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                >
                  <option value="Ganjil">Semester Ganjil</option>
                  <option value="Genap">Semester Genap</option>
                </select>
              </div>

              {(!editingYear || !editingYear.isActive) && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status Tahun Ajaran
                  </label>
                  <select
                    value={newStatus}
                    onChange={(e) =>
                      setNewStatus(e.target.value as "Persiapan" | "Arsip")
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                  >
                    <option value="Persiapan">Persiapan (Belum Aktif)</option>
                    <option value="Arsip">Arsip (Riwayat)</option>
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsYearModalOpen(false)}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={submittingYear}
                  className="bg-blue-600 text-white hover:bg-blue-700"
                >
                  {submittingYear
                    ? "Menyimpan..."
                    : editingYear
                    ? "Simpan Perubahan"
                    : "Simpan Tahun Ajaran"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
