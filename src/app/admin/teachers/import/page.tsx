"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Filter,
  Info,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { Button, Spinner } from "@/components/ui";
import {
  NIP_REGEX,
  WALI_KELAS_FORMAT_REGEX,
  normalizeNip,
  normalizeTextKey,
  type TeacherImportValidationSummary,
} from "@/lib/admin-excel";
import { validateKodeGuru } from "@/lib/kode-guru";

type TeacherImportValidatedRow = TeacherImportValidationSummary["rows"][number];

function revalidateTeacherRowsClient(
  rows: TeacherImportValidatedRow[]
): TeacherImportValidatedRow[] {
  const namesByNip = new Map<string, Set<string>>();
  const kodesByNip = new Map<string, Set<string>>();
  const nipsByKodeGuru = new Map<string, Set<string>>();
  const nipsByWaliKelas = new Map<string, Set<string>>();
  const waliKelasByNip = new Map<string, Set<string>>();

  for (const r of rows) {
    const nipKey = normalizeTextKey(normalizeNip(r.nip));
    const nameKey = normalizeTextKey(r.namaGuru);
    const kodeCheck = validateKodeGuru(r.kodeGuru);
    const walasClean = String(r.waliKelas || "").trim().replace(/\s+/g, " ");
    const walasKey = normalizeTextKey(walasClean);

    if (nipKey && nameKey) {
      if (!namesByNip.has(nipKey)) namesByNip.set(nipKey, new Set());
      namesByNip.get(nipKey)!.add(nameKey);
    }
    if (nipKey && kodeCheck.value) {
      if (!kodesByNip.has(nipKey)) kodesByNip.set(nipKey, new Set());
      kodesByNip.get(nipKey)!.add(kodeCheck.value);
    }
    if (kodeCheck.valid) {
      const claimId = nipKey || `__row_${r.rowNumber}`;
      if (!nipsByKodeGuru.has(kodeCheck.value)) {
        nipsByKodeGuru.set(kodeCheck.value, new Set());
      }
      nipsByKodeGuru.get(kodeCheck.value)!.add(claimId);
    }
    if (walasKey && WALI_KELAS_FORMAT_REGEX.test(walasClean)) {
      if (nipKey) {
        if (!nipsByWaliKelas.has(walasKey)) nipsByWaliKelas.set(walasKey, new Set());
        nipsByWaliKelas.get(walasKey)!.add(nipKey);
        if (!waliKelasByNip.has(nipKey)) waliKelasByNip.set(nipKey, new Set());
        waliKelasByNip.get(nipKey)!.add(walasKey);
      }
    }
  }

  return rows.map((row) => {
    const errors: string[] = [];
    const fieldErrors: Partial<
      Record<
        "namaGuru" | "kodeGuru" | "nip" | "mataPelajaran" | "waliKelas",
        string
      >
    > = {};

    const namaGuru = String(row.namaGuru || "").trim().replace(/\s+/g, " ");
    const kodeCheck = validateKodeGuru(row.kodeGuru);
    const kodeGuru = kodeCheck.value;
    const nip = normalizeNip(row.nip);
    const mataPelajaran = String(row.mataPelajaran || "").trim().replace(/\s+/g, " ");
    const waliKelas = String(row.waliKelas || "").trim().replace(/\s+/g, " ");

    if (!namaGuru) {
      errors.push("Nama Guru wajib diisi.");
      fieldErrors.namaGuru = "Wajib diisi";
    }

    if (!kodeCheck.valid) {
      errors.push(kodeCheck.error || "Kode Guru tidak valid.");
      fieldErrors.kodeGuru = kodeGuru ? "Harus 2 digit angka" : "Wajib diisi";
    }

    if (!nip) {
      errors.push("NIP wajib diisi.");
      fieldErrors.nip = "Wajib diisi";
    } else if (!NIP_REGEX.test(nip)) {
      errors.push(
        "Format NIP tidak valid (3–30 karakter huruf, angka, titik, spasi, atau tanda hubung)."
      );
      fieldErrors.nip = "Format tidak valid";
    }

    if (!mataPelajaran) {
      errors.push("Mata Pelajaran wajib diisi.");
      fieldErrors.mataPelajaran = "Wajib diisi";
    }

    if (waliKelas && !WALI_KELAS_FORMAT_REGEX.test(waliKelas)) {
      errors.push(
        `Format Wali Kelas "${waliKelas}" tidak valid. Gunakan format "Jenjang Jurusan Rombel" (contoh: XI PPLG 2).`
      );
      fieldErrors.waliKelas = "Format tidak valid";
    }

    const nipKey = normalizeTextKey(nip);
    if (nipKey && (namesByNip.get(nipKey)?.size || 0) > 1) {
      errors.push(
        `NIP "${nip}" memiliki Nama Guru yang berbeda-beda dalam file.`
      );
      fieldErrors.namaGuru = fieldErrors.namaGuru || "Nama beda untuk NIP sama";
    }

    if (nipKey && (kodesByNip.get(nipKey)?.size || 0) > 1) {
      errors.push(
        `NIP "${nip}" memiliki Kode Guru yang berbeda-beda dalam file.`
      );
      fieldErrors.kodeGuru = fieldErrors.kodeGuru || "Kode tidak konsisten";
    }

    if (kodeCheck.valid && (nipsByKodeGuru.get(kodeGuru)?.size || 0) > 1) {
      errors.push(
        `Konflik dalam file: Kode Guru "${kodeGuru}" digunakan oleh lebih dari satu guru.`
      );
      fieldErrors.kodeGuru = fieldErrors.kodeGuru || "Kode Guru duplikat";
    }

    if (nipKey && (waliKelasByNip.get(nipKey)?.size || 0) > 1) {
      errors.push(
        `Satu guru (${nip}) tidak dapat ditugaskan ke lebih dari satu rombel Wali Kelas.`
      );
      fieldErrors.waliKelas = fieldErrors.waliKelas || "Lebih dari 1 rombel";
    }

    const walasKey = normalizeTextKey(waliKelas);
    if (walasKey && (nipsByWaliKelas.get(walasKey)?.size || 0) > 1) {
      errors.push(
        `Konflik dalam file: Rombel "${waliKelas}" ditetapkan untuk lebih dari satu guru.`
      );
      fieldErrors.waliKelas = fieldErrors.waliKelas || "Konflik antar baris";
    }

    return {
      ...row,
      errors,
      fieldErrors,
      isValid: errors.length === 0,
    };
  });
}

export default function AdminImportTeachersPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [loading, setLoading] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [filterOnlyErrors, setFilterOnlyErrors] = useState(false);
  const [validation, setValidation] =
    useState<TeacherImportValidationSummary | null>(null);
  const [commitResult, setCommitResult] = useState<{
    createdCount: number;
    updatedCount: number;
    totalTeachersProcessed: number;
    totalSubjectsLinked: number;
    totalWaliKelasAssigned: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [revalidating, setRevalidating] = useState(false);
  const [needsServerValidation, setNeedsServerValidation] = useState(false);
  const revalidateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revalidateSeqRef = useRef(0);
  const editSnapshotRef = useRef<string>("");

  useEffect(() => {
    return () => {
      if (revalidateTimerRef.current) {
        clearTimeout(revalidateTimerRef.current);
      }
    };
  }, []);

  async function revalidateWithServer(rowsToValidate: TeacherImportValidatedRow[]) {
    if (revalidateTimerRef.current) {
      clearTimeout(revalidateTimerRef.current);
      revalidateTimerRef.current = null;
    }

    const seq = ++revalidateSeqRef.current;
    setRevalidating(true);
    try {
      const payloadRows = rowsToValidate.map((r) => ({
        rowNumber: r.rowNumber,
        namaGuru: r.namaGuru,
        kodeGuru: r.kodeGuru,
        nip: r.nip,
        mataPelajaran: r.mataPelajaran,
        waliKelas: r.waliKelas,
      }));
      const res = await fetch("/api/admin/teachers/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: payloadRows, mode: "validate" }),
      });
      const json = await res.json();
      if (seq !== revalidateSeqRef.current) return;
      if (res.ok && json.success && json.data) {
        setValidation(json.data);
        setNeedsServerValidation(false);
      }
    } catch {
      // Keep client-side state if server validation request fails transiently
    } finally {
      if (seq === revalidateSeqRef.current) {
        setRevalidating(false);
      }
    }
  }

  function handleCellChange(
    rowNumber: number,
    field: "namaGuru" | "kodeGuru" | "nip" | "mataPelajaran" | "waliKelas",
    value: string
  ) {
    setValidation((prev) => {
      if (!prev) return prev;
      const updatedRows = prev.rows.map((r) =>
        r.rowNumber === rowNumber ? { ...r, [field]: value } : r
      );
      const clientValidated = revalidateTeacherRowsClient(updatedRows);
      const validRows = clientValidated.filter((r) => r.isValid).length;
      const invalidRows = clientValidated.length - validRows;

      setNeedsServerValidation(true);
      if (revalidateTimerRef.current) {
        clearTimeout(revalidateTimerRef.current);
      }
      revalidateTimerRef.current = setTimeout(() => {
        void revalidateWithServer(clientValidated);
      }, 450);

      return {
        ...prev,
        rows: clientValidated,
        validRows,
        invalidRows,
        canCommit: false,
      };
    });
  }

  async function handleDownloadTemplate() {
    setDownloadingTemplate(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/teachers/import/template", {
        cache: "no-store",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.message || "Gagal mengunduh template impor guru");
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "template_impor_guru_learnix.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal mengunduh template impor guru"
      );
    } finally {
      setDownloadingTemplate(false);
    }
  }

  async function handleFileUpload(file: File) {
    setLoading(true);
    setErrorMsg(null);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array", raw: false });
      const firstSheetName = wb.SheetNames[0];
      const ws = wb.Sheets[firstSheetName];
      const rawData = XLSX.utils.sheet_to_json(ws, {
        header: 1,
        defval: "",
        raw: false,
      }) as unknown[][];

      const nonEmptyRows = (rawData || []).filter((row) =>
        row.some(
          (cell) =>
            cell !== undefined &&
            cell !== null &&
            cell.toString().trim().length > 0
        )
      );

      if (nonEmptyRows.length < 2) {
        setErrorMsg(
          "File kosong atau tidak memiliki baris data setelah baris header."
        );
        return;
      }

      const headerCells = nonEmptyRows[0].map((h) =>
        (h || "").toString().toLowerCase().replace(/[\s_()-]/g, "")
      );

      const findColIndex = (...aliases: string[]) => {
        for (const alias of aliases) {
          const exact = headerCells.findIndex((h) => h === alias);
          if (exact !== -1) return exact;
        }
        for (const alias of aliases) {
          const partial = headerCells.findIndex((h) => h.includes(alias));
          if (partial !== -1) return partial;
        }
        return -1;
      };

      const namaIdx = findColIndex("namaguru", "namalengkap", "nama", "name");
      const kodeGuruIdx = findColIndex("kodeguru", "kode");
      const nipIdx = findColIndex("nip", "nomorindukpegawai");
      const mapelIdx = findColIndex(
        "matapelajaran",
        "mapel",
        "subject",
        "bidangstudi"
      );
      const walasIdx = findColIndex("walikelasopsional", "walikelas", "homeroom");

      if (namaIdx === -1 || kodeGuruIdx === -1 || nipIdx === -1 || mapelIdx === -1) {
        setErrorMsg(
          'Header kolom wajib tidak lengkap. Pastikan file memiliki kolom "Nama Guru", "Kode Guru", "NIP", dan "Mata Pelajaran" (serta "Wali Kelas (Opsional)").'
        );
        return;
      }

      const parsedRows = [];
      for (let i = 1; i < nonEmptyRows.length; i++) {
        const r = nonEmptyRows[i];
        const getStr = (idx: number) =>
          idx !== -1 && r[idx] !== undefined && r[idx] !== null
            ? String(r[idx]).trim()
            : "";

        parsedRows.push({
          rowNumber: i + 1,
          namaGuru: getStr(namaIdx),
          kodeGuru: getStr(kodeGuruIdx),
          nip: getStr(nipIdx),
          mataPelajaran: getStr(mapelIdx),
          waliKelas: getStr(walasIdx),
        });
      }

      const res = await fetch("/api/admin/teachers/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: parsedRows, mode: "validate" }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal memvalidasi data guru");
      }

      setValidation(json.data);
      setNeedsServerValidation(false);
      setStep(2);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal membaca atau memvalidasi file Excel"
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmCommit() {
    if (!validation || !validation.canCommit) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const payloadRows = validation.rows.map((r) => ({
        rowNumber: r.rowNumber,
        namaGuru: r.namaGuru,
        kodeGuru: r.kodeGuru,
        nip: r.nip,
        mataPelajaran: r.mataPelajaran,
        waliKelas: r.waliKelas,
      }));

      const res = await fetch("/api/admin/teachers/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: payloadRows, mode: "commit" }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.data) setValidation(json.data);
        throw new Error(json.message || "Gagal menyimpan data impor guru");
      }

      setCommitResult(json.data);
      setStep(3);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menyimpan data impor guru"
      );
    } finally {
      setLoading(false);
    }
  }

  const displayedRows = (validation?.rows || []).filter(
    (r) => !filterOnlyErrors || !r.isValid
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
            <Link
              href="/admin/teachers"
              className="flex items-center gap-1 transition hover:text-blue-600"
            >
              <ArrowLeft className="size-3" /> Manajemen Guru
            </Link>
            <span>/</span>
            <span className="text-blue-600">Impor Guru Excel</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Impor Data Guru via Excel
          </h1>
          <p className="text-sm text-slate-500">
            Tambahkan akun guru dan penugasan mata pelajaran secara massal tanpa
            duplikasi akun.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadTemplate}
          disabled={downloadingTemplate}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50 sm:self-auto"
        >
          <Download className="size-4" />
          <span>
            {downloadingTemplate
              ? "Menyiapkan Template..."
              : "Unduh Template Excel (.xlsx)"}
          </span>
        </button>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-3 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs text-xs">
        {[
          { num: 1, label: "1. Unggah Berkas Excel" },
          { num: 2, label: "2. Pratinjau & Validasi" },
          { num: 3, label: "3. Selesai" },
        ].map((s) => (
          <div
            key={s.num}
            className={`flex items-center gap-2 rounded-xl px-3 py-2 font-semibold ${
              step === s.num
                ? "bg-blue-600 text-white"
                : step > s.num
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-50 text-slate-400"
            }`}
          >
            <span>{s.label}</span>
          </div>
        ))}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-rose-600" />
          <div className="flex-1 text-xs leading-relaxed font-medium">
            {errorMsg}
          </div>
        </div>
      )}

      {/* STEP 1: Upload */}
      {step === 1 && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-5 text-xs text-blue-950 space-y-2">
            <div className="flex items-center gap-2 font-bold">
              <Info className="size-4 text-blue-600" />
              <span>Ketentuan Template &amp; Pengelompokan NIP</span>
            </div>
            <ul className="list-disc pl-5 space-y-1 text-blue-900/90">
              <li>
                Kolom wajib:{" "}
                <strong>
                  Nama Guru, NIP, Mata Pelajaran, Wali Kelas (Opsional)
                </strong>
                .
              </li>
              <li>
                Guru yang mengajar lebih dari satu mata pelajaran dapat ditulis
                dalam beberapa baris menggunakan <strong>NIP yang sama</strong>{" "}
                untuk digabungkan menjadi satu akun guru.
              </li>
              <li>
                Mata Pelajaran harus sesuai persis dengan data mata pelajaran
                yang sudah terdaftar di Learnix (lihat sheet{" "}
                <em>Referensi Mapel &amp; Rombel</em> pada template).
              </li>
              <li>
                Format Wali Kelas (jika diisi):{" "}
                <code>Jenjang Jurusan Rombel</code> (contoh:{" "}
                <code>XI PPLG 2</code>, <code>X TJKT 3</code>).
              </li>
            </ul>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFileUpload(f);
            }}
            className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-12 text-center transition ${
              dragActive
                ? "border-blue-500 bg-blue-50/60"
                : "border-slate-300 bg-white hover:border-blue-400"
            }`}
          >
            {loading ? (
              <div className="flex flex-col items-center gap-3">
                <Spinner size="lg" />
                <p className="text-sm font-semibold text-slate-700">
                  Memvalidasi isi berkas Excel...
                </p>
              </div>
            ) : (
              <>
                <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-blue-50 text-blue-600">
                  <FileSpreadsheet className="size-7" />
                </div>
                <h2 className="text-base font-bold text-slate-900">
                  Seret dan lepaskan file Excel di sini
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Mendukung format <code>.xlsx</code> atau <code>.xls</code>
                </p>
                <label className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700">
                  <Upload className="size-4" />
                  <span>Pilih Berkas Excel</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleFileUpload(f);
                      e.target.value = "";
                    }}
                  />
                </label>
              </>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: Preview & Validation */}
      {step === 2 && validation && (
        <div className="space-y-6">
          {/* Summary Cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Ringkasan Baris
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-slate-900">
                  {validation.totalRows}
                </span>
                <span className="text-xs text-slate-500">
                  ({validation.validRows} valid • {validation.invalidRows} error)
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Akun Guru Baru
                </span>
                <UserPlus className="size-4 text-blue-600" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-blue-700">
                {validation.newTeacherCount}
              </div>
              <div className="text-[11px] text-slate-500">
                Dikelompokkan berdasarkan NIP unik
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Pembaruan Aman
                </span>
                <UserCheck className="size-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-emerald-700">
                {validation.existingTeacherUpdateCount}
              </div>
              <div className="text-[11px] text-slate-500">
                Guru existing dengan NIP &amp; nama cocok
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Penugasan Terbaca
                </span>
                <Users className="size-4 text-indigo-600" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900">
                {validation.subjectAssignmentCount}
              </div>
              <div className="text-[11px] text-slate-500">
                Mapel • {validation.waliKelasAssignmentCount} Wali Kelas
              </div>
            </div>
          </div>

          {!validation.canCommit && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">
                  Impor belum dapat dikonfirmasi karena terdapat{" "}
                  {validation.invalidRows} baris tidak valid.
                </p>
                <p className="mt-0.5 text-amber-800">
                  Klik sel yang ditandai merah pada tabel di bawah untuk langsung
                  memperbaiki data, atau unggah ulang file Excel Anda.
                </p>
              </div>
            </div>
          )}

          {/* Grouped per-teacher preview */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-sm font-bold text-slate-900">
                Pratinjau Pengelompokan Akun Guru ({validation.groups.length}{" "}
                NIP)
              </h2>
              <p className="text-xs text-slate-500">
                Baris dengan NIP identik digabung menjadi satu akun guru.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Guru &amp; NIP</th>
                    <th className="px-4 py-3">Aksi Akun</th>
                    <th className="px-4 py-3">Mata Pelajaran</th>
                    <th className="px-4 py-3">Wali Kelas</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {validation.groups.map((g, idx) => (
                    <tr
                      key={`${g.nip}-${idx}`}
                      className={g.isValid ? "" : "bg-rose-50/40"}
                    >
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {g.namaGuru || "—"}
                          {g.kodeGuru ? (
                            <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] text-indigo-700 border border-indigo-200">
                              {g.kodeGuru}
                            </span>
                          ) : null}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          NIP: {g.nip || "—"} • Baris {g.rowNumbers.join(", ")}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {g.action === "create" ? (
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                            Akun Baru
                          </span>
                        ) : g.action === "update" ? (
                          <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Pembaruan Aman
                          </span>
                        ) : (
                          <span className="rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                            Ditolak
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {g.newSubjectNames.map((s) => (
                            <span
                              key={s}
                              className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-800"
                            >
                              + {s}
                            </span>
                          ))}
                          {g.alreadyAssignedSubjectNames.map((s) => (
                            <span
                              key={s}
                              className="rounded-md bg-slate-50 px-2 py-0.5 text-[11px] text-slate-500"
                            >
                              ✓ {s} (sudah ada)
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {g.waliKelasName ? (
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              g.waliKelasAction === "conflict"
                                ? "bg-rose-100 text-rose-700"
                                : "bg-indigo-50 text-indigo-700"
                            }`}
                          >
                            {g.waliKelasName}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {g.isValid ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="size-3.5" /> Siap
                          </span>
                        ) : (
                          <div className="space-y-0.5 text-[11px] text-rose-700">
                            {g.errors.map((err, eIdx) => (
                              <div key={eIdx}>• {err}</div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Row-level validation table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-3">
                <h2 className="text-sm font-bold text-slate-900">
                  Detail Validasi Per Baris ({displayedRows.length})
                </h2>
                {revalidating ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                    <Spinner size="sm" /> Memvalidasi...
                  </span>
                ) : (
                  <span className="hidden text-[11px] text-slate-400 sm:inline">
                    Klik sel untuk mengedit langsung
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setFilterOnlyErrors((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  filterOnlyErrors
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Filter className="size-3.5" />
                {filterOnlyErrors ? "Tampilkan Semua" : "Filter Error Saja"}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Baris</th>
                    <th className="px-4 py-3">Nama Guru</th>
                    <th className="px-4 py-3">Kode Guru</th>
                    <th className="px-4 py-3">NIP</th>
                    <th className="px-4 py-3">Mata Pelajaran</th>
                    <th className="px-4 py-3">Wali Kelas</th>
                    <th className="px-4 py-3">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedRows.map((r) => (
                    <tr
                      key={r.rowNumber}
                      className={r.isValid ? "" : "bg-rose-50/50"}
                    >
                      <td className="px-4 py-3 font-mono text-slate-500">
                        #{r.rowNumber}
                      </td>
                      <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          value={r.namaGuru}
                          placeholder={r.fieldErrors.namaGuru ? "Wajib diisi" : ""}
                          title={r.fieldErrors.namaGuru || undefined}
                          onFocus={(e) => {
                            editSnapshotRef.current = e.currentTarget.value;
                          }}
                          onChange={(e) =>
                            handleCellChange(r.rowNumber, "namaGuru", e.target.value)
                          }
                          onBlur={() => {
                            if (needsServerValidation && validation) {
                              void revalidateWithServer(validation.rows);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            } else if (e.key === "Escape") {
                              handleCellChange(
                                r.rowNumber,
                                "namaGuru",
                                editSnapshotRef.current
                              );
                              e.currentTarget.blur();
                            }
                          }}
                          className={`w-full min-w-[150px] rounded-md px-2 py-1 text-xs font-semibold transition ${
                            r.fieldErrors.namaGuru
                              ? "border border-rose-300 bg-rose-50/80 text-rose-700 focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent text-slate-900 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>
                      <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={2}
                          value={r.kodeGuru}
                          placeholder={r.fieldErrors.kodeGuru ? "00" : ""}
                          title={r.fieldErrors.kodeGuru || undefined}
                          onFocus={(e) => {
                            editSnapshotRef.current = e.currentTarget.value;
                          }}
                          onChange={(e) =>
                            handleCellChange(r.rowNumber, "kodeGuru", e.target.value)
                          }
                          onBlur={() => {
                            if (needsServerValidation && validation) {
                              void revalidateWithServer(validation.rows);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            } else if (e.key === "Escape") {
                              handleCellChange(
                                r.rowNumber,
                                "kodeGuru",
                                editSnapshotRef.current
                              );
                              e.currentTarget.blur();
                            }
                          }}
                          className={`w-full min-w-[70px] rounded-md px-2 py-1 text-xs font-mono transition ${
                            r.fieldErrors.kodeGuru
                              ? "border border-rose-300 bg-rose-50/80 font-semibold text-rose-700 focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>
                      <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          value={r.nip}
                          placeholder={r.fieldErrors.nip ? "INVALID" : ""}
                          title={r.fieldErrors.nip || undefined}
                          onFocus={(e) => {
                            editSnapshotRef.current = e.currentTarget.value;
                          }}
                          onChange={(e) =>
                            handleCellChange(r.rowNumber, "nip", e.target.value)
                          }
                          onBlur={() => {
                            if (needsServerValidation && validation) {
                              void revalidateWithServer(validation.rows);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            } else if (e.key === "Escape") {
                              handleCellChange(
                                r.rowNumber,
                                "nip",
                                editSnapshotRef.current
                              );
                              e.currentTarget.blur();
                            }
                          }}
                          className={`w-full min-w-[120px] rounded-md px-2 py-1 text-xs font-mono transition ${
                            r.fieldErrors.nip
                              ? "border border-rose-300 bg-rose-50/80 font-semibold text-rose-700 focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>
                      <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          value={r.mataPelajaran}
                          placeholder={r.fieldErrors.mataPelajaran ? "INVALID" : ""}
                          title={r.fieldErrors.mataPelajaran || undefined}
                          onFocus={(e) => {
                            editSnapshotRef.current = e.currentTarget.value;
                          }}
                          onChange={(e) =>
                            handleCellChange(
                              r.rowNumber,
                              "mataPelajaran",
                              e.target.value
                            )
                          }
                          onBlur={() => {
                            if (needsServerValidation && validation) {
                              void revalidateWithServer(validation.rows);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            } else if (e.key === "Escape") {
                              handleCellChange(
                                r.rowNumber,
                                "mataPelajaran",
                                editSnapshotRef.current
                              );
                              e.currentTarget.blur();
                            }
                          }}
                          className={`w-full min-w-[140px] rounded-md px-2 py-1 text-xs transition ${
                            r.fieldErrors.mataPelajaran
                              ? "border border-rose-300 bg-rose-50/80 font-semibold text-rose-700 focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent text-slate-800 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>
                      <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          value={r.waliKelas}
                          placeholder={
                            r.fieldErrors.waliKelas ? "Contoh: XI PPLG 2" : "—"
                          }
                          title={r.fieldErrors.waliKelas || undefined}
                          onFocus={(e) => {
                            editSnapshotRef.current = e.currentTarget.value;
                          }}
                          onChange={(e) =>
                            handleCellChange(r.rowNumber, "waliKelas", e.target.value)
                          }
                          onBlur={() => {
                            if (needsServerValidation && validation) {
                              void revalidateWithServer(validation.rows);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            } else if (e.key === "Escape") {
                              handleCellChange(
                                r.rowNumber,
                                "waliKelas",
                                editSnapshotRef.current
                              );
                              e.currentTarget.blur();
                            }
                          }}
                          className={`w-full min-w-[130px] rounded-md px-2 py-1 text-xs transition ${
                            r.fieldErrors.waliKelas
                              ? "border border-rose-300 bg-rose-50/80 font-semibold text-rose-700 focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>
                      <td className="px-4 py-3">
                        {r.isValid ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="size-3" /> VALID
                          </span>
                        ) : (
                          <div className="space-y-0.5 text-[11px] text-rose-700">
                            {r.errors.map((err, i) => (
                              <div key={i} className="flex items-start gap-1">
                                <XCircle className="mt-0.5 size-3 shrink-0" />
                                <span>{err}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setStep(1);
                setValidation(null);
                setErrorMsg(null);
              }}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Unggah File Lain
            </button>

            <Button
              type="button"
              onClick={handleConfirmCommit}
              disabled={
                !validation.canCommit ||
                loading ||
                revalidating ||
                needsServerValidation
              }
              className="bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {loading
                ? "Menyimpan..."
                : `Konfirmasi Impor (${validation.newTeacherCount + validation.existingTeacherUpdateCount} Guru)`}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: Completed */}
      {step === 3 && commitResult && (
        <div className="rounded-2xl border border-emerald-200 bg-white p-10 text-center shadow-xs space-y-4">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="size-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            Impor Data Guru Selesai
          </h2>
          <p className="mx-auto max-w-lg text-sm text-slate-600">
            Berhasil membuat <strong>{commitResult.createdCount}</strong> akun
            guru baru, memperbarui <strong>{commitResult.updatedCount}</strong>{" "}
            akun guru, menautkan{" "}
            <strong>{commitResult.totalSubjectsLinked}</strong> penugasan mata
            pelajaran, dan menetapkan{" "}
            <strong>{commitResult.totalWaliKelasAssigned}</strong> Wali Kelas.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              href="/admin/teachers"
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Lihat Daftar Guru
            </Link>
            <button
              type="button"
              onClick={() => {
                setStep(1);
                setValidation(null);
                setCommitResult(null);
              }}
              className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Impor Lagi
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
