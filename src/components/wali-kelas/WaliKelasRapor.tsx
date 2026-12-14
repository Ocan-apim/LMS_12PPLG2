"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  History,
  Upload,
  X,
} from "lucide-react";
import { Badge, Button, Spinner, WorkspaceHeader } from "@/components/ui";
import type { RaporImportPreviewResult } from "@/lib/rapor-import-service";

interface SubjectRow {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  courseClassId: string;
  courseClassName: string;
  teacherId: string;
  teacherName: string;
  importStatus: "imported" | "not_imported";
  importedStudentCount: number;
  averageFinalGrade: number | null;
  lastImportAt: string | null;
  lastFileName: string | null;
}

interface ImportHistoryRow {
  _id: string;
  subjectName: string;
  teacherName: string;
  importedByName: string;
  fileName: string;
  status: "confirmed" | "replaced";
  acceptedCount: number;
  rejectedCount: number;
  totalStudents: number;
  weightsSnapshot: {
    tugasWeight: number;
    kuisWeight: number;
    ujianWeight: number;
  };
  importedAt: string;
}

interface ImportedStudentRecord {
  studentId: string;
  studentName: string;
  nis: string;
  nisn: string;
  tugasAverage: number | null;
  kuisAverage: number | null;
  ujianAverage: number | null;
  finalGrade: number;
  gradeLetter: string;
  classification: string;
}

export function WaliKelasRapor() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rombelName, setRombelName] = useState<string>("");
  const [academicYear, setAcademicYear] = useState<string>("");
  const [semester, setSemester] = useState<"Ganjil" | "Genap">("Genap");
  const [ayOptions, setAyOptions] = useState<
    Array<{ name: string; semester?: "Ganjil" | "Genap" }>
  >([]);
  const [weights, setWeights] = useState<{
    tugasWeight: number;
    kuisWeight: number;
    ujianWeight: number;
    isConfigured: boolean;
  } | null>(null);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [importHistory, setImportHistory] = useState<ImportHistoryRow[]>([]);

  // Import modal state
  const [activeSubject, setActiveSubject] = useState<SubjectRow | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewData, setPreviewData] =
    useState<RaporImportPreviewResult | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [actionMsg, setActionMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // View imported results modal state
  const [viewSubject, setViewSubject] = useState<SubjectRow | null>(null);
  const [viewRecords, setViewRecords] = useState<ImportedStudentRecord[]>([]);
  const [loadingView, setLoadingView] = useState(false);

  const fetchRaporData = useCallback(
    async (ay?: string, sem?: "Ganjil" | "Genap") => {
      try {
        setLoading(true);
        setError(null);
        const params = new URLSearchParams();
        if (ay) params.set("academicYear", ay);
        if (sem) params.set("semester", sem);
        const q = params.toString() ? `?${params.toString()}` : "";
        const res = await fetch(`/api/wali-kelas/rapor${q}`);
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Gagal memuat data Rapor.");
        }
        const d = json.data;
        setRombelName(d.homeroomClass?.name || "Rombel");
        setAcademicYear(d.period?.academicYear || "");
        setSemester(d.period?.semester === "Ganjil" ? "Ganjil" : "Genap");
        setAyOptions(d.academicYears || []);
        setWeights(d.weights || null);
        setSubjects(d.subjects || []);
        setImportHistory(d.importHistory || []);
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : "Gagal memuat data Rapor."
        );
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
        const res = await fetch("/api/wali-kelas/rapor");
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Gagal memuat data Rapor.");
        }
        const d = json.data;
        setRombelName(d.homeroomClass?.name || "Rombel");
        setAcademicYear(d.period?.academicYear || "");
        setSemester(d.period?.semester === "Ganjil" ? "Ganjil" : "Genap");
        setAyOptions(d.academicYears || []);
        setWeights(d.weights || null);
        setSubjects(d.subjects || []);
        setImportHistory(d.importHistory || []);
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Gagal memuat data Rapor."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function openImportModal(subj: SubjectRow) {
    setActiveSubject(subj);
    setSelectedFile(null);
    setPreviewData(null);
    setConfirmOverwrite(false);
    setActionMsg(null);
  }

  async function handlePreview(file: File, subject: SubjectRow) {
    setPreviewing(true);
    setPreviewData(null);
    setActionMsg(null);
    setConfirmOverwrite(false);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("subjectId", subject.subjectId);
      fd.append("academicYear", academicYear);
      fd.append("semester", semester);

      const res = await fetch("/api/wali-kelas/rapor/preview", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setActionMsg({
          type: "error",
          text: json.message || "Gagal memvalidasi file Excel.",
        });
      } else {
        setPreviewData(json.data);
      }
    } catch {
      setActionMsg({
        type: "error",
        text: "Terjadi kesalahan jaringan saat memvalidasi file.",
      });
    } finally {
      setPreviewing(false);
    }
  }

  async function handleConfirmImport() {
    if (!activeSubject || !selectedFile || !previewData?.canConfirm) return;
    if (previewData.duplicateStatus !== "new" && !confirmOverwrite) {
      setActionMsg({
        type: "error",
        text: "Centang konfirmasi pembaruan data terlebih dahulu.",
      });
      return;
    }

    setConfirming(true);
    setActionMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("subjectId", activeSubject.subjectId);
      fd.append("academicYear", academicYear);
      fd.append("semester", semester);
      fd.append("confirmOverwrite", String(confirmOverwrite));

      const res = await fetch("/api/wali-kelas/rapor/confirm", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setActionMsg({
          type: "error",
          text: json.message || "Gagal menyimpan nilai Rapor.",
        });
      } else {
        setActionMsg({
          type: "success",
          text: json.message || "Nilai Rapor berhasil disimpan.",
        });
        await fetchRaporData(academicYear, semester);
        setTimeout(() => {
          setActiveSubject(null);
          setPreviewData(null);
          setSelectedFile(null);
        }, 1200);
      }
    } catch {
      setActionMsg({
        type: "error",
        text: "Terjadi kesalahan sistem saat menyimpan nilai Rapor.",
      });
    } finally {
      setConfirming(false);
    }
  }

  async function handleViewImported(subj: SubjectRow) {
    setViewSubject(subj);
    setViewRecords([]);
    setLoadingView(true);
    try {
      const params = new URLSearchParams({
        academicYear,
        semester,
        subjectId: subj.subjectId,
      });
      const res = await fetch(`/api/wali-kelas/rapor?${params.toString()}`);
      const json = await res.json();
      if (res.ok && json.success) {
        setViewRecords(json.data?.selectedSubjectRecords || []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingView(false);
    }
  }

  const importedCount = subjects.filter(
    (s) => s.importStatus === "imported"
  ).length;

  return (
    <div className="space-y-6">
      <WorkspaceHeader
        eyebrow={`Wali Kelas • ${rombelName || "..."}`}
        title="Import Nilai Rapor"
        description="Kumpulkan dan impor file Excel nilai Rapor dari masing-masing guru mata pelajaran untuk rombel Anda."
      />

      {/* Period & Weights Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Tahun Ajaran
            </label>
            <select
              value={academicYear}
              onChange={(e) => {
                const nextAy = e.target.value;
                setAcademicYear(nextAy);
                fetchRaporData(nextAy, semester);
              }}
              className="mt-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
            >
              {Array.from(
                new Set([
                  ...ayOptions.map((a) => a.name.split("-")[0].trim()),
                  ...(academicYear ? [academicYear] : []),
                ])
              ).map((ay) => (
                <option key={ay} value={ay}>
                  {ay}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Semester
            </label>
            <select
              value={semester}
              onChange={(e) => {
                const nextSem =
                  e.target.value === "Ganjil" ? "Ganjil" : "Genap";
                setSemester(nextSem);
                fetchRaporData(academicYear, nextSem);
              }}
              className="mt-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </div>
        </div>

        {weights && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-500">
              Bobot Kurikulum:
            </span>
            <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-bold text-blue-700">
              Tugas {weights.tugasWeight}% • Kuis {weights.kuisWeight}% • Ujian{" "}
              {weights.ujianWeight}%
            </span>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
              {importedCount} / {subjects.length} Mapel Terimpor
            </span>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex min-h-[260px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <Spinner size="lg" />
        </div>
      ) : subjects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center text-slate-500">
          <FileSpreadsheet className="mx-auto mb-2 size-10 text-slate-300" />
          <p className="text-sm font-bold text-slate-700">
            Belum ada mata pelajaran aktif pada rombel ini.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-bold text-slate-900">
              Daftar Mata Pelajaran Rombel {rombelName}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Mata Pelajaran</th>
                  <th className="px-5 py-3">Guru Pengampu</th>
                  <th className="px-5 py-3">Status Impor</th>
                  <th className="px-5 py-3">Siswa</th>
                  <th className="px-5 py-3">Rata-Rata Akhir</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map((subj) => (
                  <tr key={subj.subjectId} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-bold text-slate-900">
                      {subj.subjectName}
                      {subj.subjectCode && (
                        <span className="ml-2 text-[11px] font-normal text-slate-400">
                          ({subj.subjectCode})
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {subj.teacherName}
                    </td>
                    <td className="px-5 py-3.5">
                      {subj.importStatus === "imported" ? (
                        <Badge variant="green">Sudah Diimport</Badge>
                      ) : (
                        <Badge variant="gray">Belum Diimport</Badge>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {subj.importStatus === "imported"
                        ? `${subj.importedStudentCount} siswa`
                        : "-"}
                    </td>
                    <td className="px-5 py-3.5 font-bold text-slate-900">
                      {subj.averageFinalGrade !== null
                        ? subj.averageFinalGrade
                        : "-"}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        {subj.importStatus === "imported" && (
                          <button
                            type="button"
                            onClick={() => handleViewImported(subj)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="size-3.5" />
                            <span>Lihat</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openImportModal(subj)}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-700"
                        >
                          <Upload className="size-3.5" />
                          <span>
                            {subj.importStatus === "imported"
                              ? "Perbarui Excel"
                              : "Import Excel"}
                          </span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Import History */}
      {importHistory.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
            <History className="size-4 text-slate-500" />
            <h2 className="text-sm font-bold text-slate-900">
              Riwayat Impor Nilai Rapor
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-5 py-3">Mata Pelajaran</th>
                  <th className="px-5 py-3">File</th>
                  <th className="px-5 py-3">Diterima</th>
                  <th className="px-5 py-3">Bobot</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {importHistory.map((h) => (
                  <tr key={h._id}>
                    <td className="px-5 py-3 text-slate-600">
                      {new Date(h.importedAt).toLocaleString("id-ID")}
                    </td>
                    <td className="px-5 py-3 font-semibold text-slate-800">
                      {h.subjectName}
                    </td>
                    <td className="px-5 py-3 text-slate-500">{h.fileName}</td>
                    <td className="px-5 py-3 text-slate-700">
                      {h.acceptedCount} / {h.totalStudents}
                    </td>
                    <td className="px-5 py-3 text-slate-500">
                      T {h.weightsSnapshot?.tugasWeight}% • K{" "}
                      {h.weightsSnapshot?.kuisWeight}% • U{" "}
                      {h.weightsSnapshot?.ujianWeight}%
                    </td>
                    <td className="px-5 py-3">
                      <Badge
                        variant={h.status === "confirmed" ? "green" : "gray"}
                      >
                        {h.status === "confirmed" ? "Aktif" : "Digantikan"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Upload & Preview Modal */}
      {activeSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Import Nilai Rapor — {activeSubject.subjectName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Rombel {rombelName} • {academicYear} ({semester}) • Guru:{" "}
                  {activeSubject.teacherName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSubject(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5">
              <label className="block text-xs font-bold text-slate-700 mb-2">
                Pilih File Excel Hasil Export Guru (.xlsx)
              </label>
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setSelectedFile(f);
                  if (f) {
                    handlePreview(f, activeSubject);
                  } else {
                    setPreviewData(null);
                  }
                }}
                className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-3.5 file:py-2 file:text-xs file:font-bold file:text-white hover:file:bg-blue-700"
              />
            </div>

            {previewing && (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
                <Spinner size="md" />
                <span>Memvalidasi metadata dan menghitung pratinjau nilai...</span>
              </div>
            )}

            {actionMsg && (
              <div
                className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
                  actionMsg.type === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {actionMsg.type === "success" ? (
                  <CheckCircle2 className="size-4 shrink-0" />
                ) : (
                  <AlertCircle className="size-4 shrink-0" />
                )}
                <span>{actionMsg.text}</span>
              </div>
            )}

            {previewData && (
              <div className="space-y-4">
                {previewData.errors.length > 0 && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-rose-800">
                      <AlertCircle className="size-4 shrink-0" />
                      <span>
                        Ditemukan {previewData.errors.length} Kesalahan Validasi
                      </span>
                    </div>
                    <ul className="list-disc pl-5 text-xs text-rose-700 space-y-1">
                      {previewData.errors.map((err, idx) => (
                        <li key={idx}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {previewData.warnings.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-800">
                      <AlertTriangle className="size-4 shrink-0" />
                      <span>Peringatan</span>
                    </div>
                    <ul className="list-disc pl-5 text-xs text-amber-700 space-y-1">
                      {previewData.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {previewData.summary && (
                  <div className="grid gap-3 sm:grid-cols-4 text-xs">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-slate-400 font-semibold">Siswa</p>
                      <p className="mt-0.5 text-sm font-bold text-slate-900">
                        {previewData.summary.totalStudents} siswa
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-slate-400 font-semibold">Aktivitas</p>
                      <p className="mt-0.5 text-sm font-bold text-slate-900">
                        {previewData.summary.totalActivities} kolom
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-slate-400 font-semibold">
                        Sel Terisi / Kosong
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-slate-900">
                        {previewData.summary.availableGradeCount} /{" "}
                        {previewData.summary.missingGradeCount}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-slate-400 font-semibold">
                        Bobot Rapor
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-slate-900">
                        T {previewData.weights.tugasWeight}% • K{" "}
                        {previewData.weights.kuisWeight}% • U{" "}
                        {previewData.weights.ujianWeight}%
                      </p>
                    </div>
                  </div>
                )}

                {previewData.studentPreviews.length > 0 && (
                  <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Nama Siswa</th>
                          <th className="px-3 py-2">Rata Tugas</th>
                          <th className="px-3 py-2">Rata Kuis</th>
                          <th className="px-3 py-2">Rata Ujian</th>
                          <th className="px-3 py-2">Nilai Akhir</th>
                          <th className="px-3 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {previewData.studentPreviews.map((st) => (
                          <tr key={st.studentId}>
                            <td className="px-3 py-2 font-semibold text-slate-800">
                              {st.studentName}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {st.tugasAverage ?? "-"}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {st.kuisAverage ?? "-"}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {st.ujianAverage ?? "-"}
                            </td>
                            <td className="px-3 py-2 font-bold text-slate-900">
                              {st.finalGrade !== null
                                ? `${st.finalGrade} (${st.gradeLetter})`
                                : "-"}
                            </td>
                            <td className="px-3 py-2">
                              {st.complete ? (
                                <Badge variant="green">Lengkap</Badge>
                              ) : (
                                <Badge variant="red">
                                  Kurang: {st.missingComponents.join(", ")}
                                </Badge>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {previewData.canConfirm &&
                  previewData.duplicateStatus !== "new" && (
                    <label className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmOverwrite}
                        onChange={(e) => setConfirmOverwrite(e.target.checked)}
                        className="rounded border-amber-400"
                      />
                      <span>
                        Saya mengerti data Rapor sebelumnya akan diperbarui
                        dengan file ini.
                      </span>
                    </label>
                  )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setActiveSubject(null)}
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    disabled={
                      !previewData.canConfirm ||
                      confirming ||
                      (previewData.duplicateStatus !== "new" &&
                        !confirmOverwrite)
                    }
                    onClick={handleConfirmImport}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                  >
                    {confirming ? "Menyimpan..." : "Konfirmasi & Simpan Rapor"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* View Imported Results Modal */}
      {viewSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Hasil Nilai Rapor — {viewSubject.subjectName}
                </h3>
                <p className="text-xs text-slate-500">
                  Rombel {rombelName} • {academicYear} ({semester})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewSubject(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="size-5" />
              </button>
            </div>

            {loadingView ? (
              <div className="py-10 text-center">
                <Spinner size="md" />
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">No</th>
                      <th className="px-3 py-2">Nama Siswa</th>
                      <th className="px-3 py-2">Tugas</th>
                      <th className="px-3 py-2">Kuis</th>
                      <th className="px-3 py-2">Ujian</th>
                      <th className="px-3 py-2">Nilai Akhir</th>
                      <th className="px-3 py-2">Predikat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {viewRecords.map((r, idx) => (
                      <tr key={r.studentId}>
                        <td className="px-3 py-2 text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-2 font-semibold text-slate-800">
                          {r.studentName}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {r.tugasAverage ?? "-"}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {r.kuisAverage ?? "-"}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {r.ujianAverage ?? "-"}
                        </td>
                        <td className="px-3 py-2 font-bold text-slate-900">
                          {r.finalGrade}
                        </td>
                        <td className="px-3 py-2">
                          <Badge variant="blue">
                            {r.gradeLetter} ({r.classification})
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
