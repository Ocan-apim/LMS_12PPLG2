"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Filter,
  Info,
  Upload,
  Users,
  XCircle,
} from "lucide-react";
import { Button, Spinner } from "@/components/ui";
import { KODE_GURU_REGEX } from "@/lib/kode-guru";
import {
  formatApplicableGradesLabel,
  parseApplicableGrades,
} from "@/lib/subject-classification";
import type {
  SubjectImportValidationSummary,
  ValidatedRefJurusanRow,
  ValidatedSubjectImportRow,
} from "@/lib/subject-import";

function revalidateSubjectRowsClient(
  rows: ValidatedSubjectImportRow[],
  refRows: ValidatedRefJurusanRow[]
): {
  rows: ValidatedSubjectImportRow[];
  refRows: ValidatedRefJurusanRow[];
} {
  const codeCounts = new Map<string, number>();
  for (const r of rows) {
    const c = String(r.kode || "").trim().toUpperCase();
    if (c) codeCounts.set(c, (codeCounts.get(c) || 0) + 1);
  }

  const nextRows = rows.map((row) => {
    const errors: string[] = [];
    const fieldErrors: ValidatedSubjectImportRow["fieldErrors"] = {};

    const kode = String(row.kode || "").trim().toUpperCase();
    const nama = String(row.nama || "").trim().replace(/\s+/g, " ");
    const kategoriJurusan = String(row.kategoriJurusan || "").trim();
    const jenjang = String(row.jenjang || "").trim();
    const guruPengampu = String(row.guruPengampu || "").trim();

    if (!kode) {
      errors.push("Kode Mata Pelajaran wajib diisi.");
      fieldErrors.kode = "Wajib diisi";
    } else if (/\s/.test(kode)) {
      errors.push(`Kode Mata Pelajaran "${kode}" tidak boleh mengandung spasi.`);
      fieldErrors.kode = "Tidak boleh ada spasi";
    } else if ((codeCounts.get(kode) || 0) > 1) {
      errors.push(`Kode Mata Pelajaran "${kode}" duplikat di dalam file.`);
      fieldErrors.kode = "Duplikat di file";
    }

    if (!nama) {
      errors.push("Nama Mata Pelajaran wajib diisi.");
      fieldErrors.nama = "Wajib diisi";
    }

    if (!kategoriJurusan) {
      errors.push("Kategori / Kode Jurusan wajib diisi.");
      fieldErrors.kategoriJurusan = "Wajib diisi";
    }

    const gradeCheck = parseApplicableGrades(jenjang);
    if (gradeCheck.error) {
      errors.push(gradeCheck.error);
      fieldErrors.jenjang = gradeCheck.fieldError || "Jenjang tidak valid";
    }

    if (!guruPengampu) {
      errors.push("Guru Pengampu wajib diisi minimal 1 Kode Guru.");
      fieldErrors.guruPengampu = "Wajib diisi";
    } else {
      const tokens = guruPengampu.split(",").map((t) => t.trim());
      if (tokens.some((t) => t === "")) {
        errors.push(
          "Format Guru Pengampu tidak valid (terdapat koma berlebih atau kosong)."
        );
        fieldErrors.guruPengampu = "Format koma tidak valid";
      } else {
        const seen = new Set<string>();
        for (const token of tokens) {
          if (!KODE_GURU_REGEX.test(token)) {
            errors.push(
              `Kode Guru harus terdiri dari tepat 2 digit ("${token}").`
            );
            fieldErrors.guruPengampu =
              fieldErrors.guruPengampu || "Format Kode Guru tidak valid";
          } else if (seen.has(token)) {
            errors.push(
              `Kode Guru ${token} duplikat pada baris mata pelajaran yang sama.`
            );
            fieldErrors.guruPengampu =
              fieldErrors.guruPengampu || "Kode Guru duplikat";
          } else {
            seen.add(token);
          }
        }
      }
    }

    return {
      ...row,
      applicableGrades: gradeCheck.grades,
      errors,
      fieldErrors,
      isValid: errors.length === 0,
      status: (errors.length === 0 ? "VALID" : "ERROR") as "VALID" | "ERROR",
    };
  });

  const refCounts = new Map<string, number>();
  for (const r of refRows) {
    const c = String(r.kodeJurusan || "").trim().toUpperCase();
    if (c) refCounts.set(c, (refCounts.get(c) || 0) + 1);
  }

  const nextRefRows = refRows.map((r) => {
    const c = String(r.kodeJurusan || "").trim().toUpperCase();
    let error: string | undefined;
    if (c && (refCounts.get(c) || 0) > 1) {
      error = `Kode Jurusan ${c} duplikat pada tabel referensi.`;
    }
    return {
      ...r,
      isValid: !error,
      error,
    };
  });

  return { rows: nextRows, refRows: nextRefRows };
}

export default function AdminImportSubjectsPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [loading, setLoading] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [filterOnlyErrors, setFilterOnlyErrors] = useState(false);
  const [validation, setValidation] =
    useState<SubjectImportValidationSummary | null>(null);
  const [commitResult, setCommitResult] = useState<{
    importedSubjectsCount: number;
    createdAssociationsCount: number;
    skippedOrRejectedCount: number;
    errors: string[];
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

  async function revalidateWithServer(
    rowsToValidate: ValidatedSubjectImportRow[],
    refRowsToValidate: ValidatedRefJurusanRow[]
  ) {
    if (revalidateTimerRef.current) {
      clearTimeout(revalidateTimerRef.current);
      revalidateTimerRef.current = null;
    }

    const seq = ++revalidateSeqRef.current;
    setRevalidating(true);
    try {
      const payloadRows = rowsToValidate.map((r) => ({
        rowNumber: r.rowNumber,
        kode: r.kode,
        nama: r.nama,
        kategoriJurusan: r.kategoriJurusan,
        jenjang: r.jenjang,
        guruPengampu: r.guruPengampu,
      }));
      const payloadRefRows = refRowsToValidate
        .filter((r) => String(r.kodeJurusan || "").trim().length > 0)
        .map((r) => ({
          rowNumber: r.rowNumber,
          kodeJurusan: r.kodeJurusan,
        }));

      const res = await fetch("/api/admin/subjects/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: payloadRows,
          refJurusanRows: payloadRefRows,
          mode: "validate",
        }),
      });
      const json = await res.json();
      if (seq !== revalidateSeqRef.current) return;
      if (res.ok && json.success && json.data) {
        setValidation(json.data);
        setNeedsServerValidation(false);
      }
    } catch {
      // Keep client-side validation state on transient network failure
    } finally {
      if (seq === revalidateSeqRef.current) {
        setRevalidating(false);
      }
    }
  }

  function handleCellChange(
    rowNumber: number,
    field: "kode" | "nama" | "kategoriJurusan" | "jenjang" | "guruPengampu",
    value: string
  ) {
    setValidation((prev) => {
      if (!prev) return prev;
      const updatedRows = prev.rows.map((r) =>
        r.rowNumber === rowNumber ? { ...r, [field]: value } : r
      );
      const clientRes = revalidateSubjectRowsClient(
        updatedRows,
        prev.refJurusanRows
      );
      const validRows = clientRes.rows.filter((r) => r.isValid).length;
      const invalidRows = clientRes.rows.length - validRows;

      setNeedsServerValidation(true);
      if (revalidateTimerRef.current) {
        clearTimeout(revalidateTimerRef.current);
      }
      revalidateTimerRef.current = setTimeout(() => {
        void revalidateWithServer(clientRes.rows, clientRes.refRows);
      }, 450);

      return {
        ...prev,
        rows: clientRes.rows,
        refJurusanRows: clientRes.refRows,
        validRows,
        invalidRows,
        canCommit: false,
      };
    });
  }

  function handleRefCellChange(rowNumber: number, value: string) {
    setValidation((prev) => {
      if (!prev) return prev;
      const updatedRef = prev.refJurusanRows.map((r) =>
        r.rowNumber === rowNumber ? { ...r, kodeJurusan: value } : r
      );
      const clientRes = revalidateSubjectRowsClient(prev.rows, updatedRef);
      const refJurusanInvalid = clientRes.refRows.filter(
        (r) => !r.isValid
      ).length;

      setNeedsServerValidation(true);
      if (revalidateTimerRef.current) {
        clearTimeout(revalidateTimerRef.current);
      }
      revalidateTimerRef.current = setTimeout(() => {
        void revalidateWithServer(clientRes.rows, clientRes.refRows);
      }, 450);

      return {
        ...prev,
        rows: clientRes.rows,
        refJurusanRows: clientRes.refRows,
        refJurusanInvalid,
        canCommit: false,
      };
    });
  }

  async function handleDownloadTemplate() {
    setDownloadingTemplate(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/subjects/import/template", {
        cache: "no-store",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(
          json?.message || "Gagal mengunduh template impor mata pelajaran"
        );
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "template_impor_mapel_learnix.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal mengunduh template impor mata pelajaran"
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
        (h || "").toString().toLowerCase().replace(/[\s_()/\\-]/g, "")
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

      const kodeIdx = findColIndex("kode", "kodemapel", "kodematapelajaran");
      const namaIdx = findColIndex(
        "namamatapelajaran",
        "namamapel",
        "matapelajaran",
        "nama"
      );
      const kategoriIdx = findColIndex(
        "kategorikodejurusan",
        "kategori",
        "kategorijurusan"
      );
      const jenjangIdx = findColIndex(
        "jenjang",
        "tingkat",
        "kelas",
        "applicablegrades"
      );
      const guruIdx = findColIndex("gurupengampu", "kodeguru", "guru");
      // Optional 1-column reference table header ("Kode Jurusan")
      const refJurusanIdx = headerCells.findIndex(
        (h, idx) =>
          idx !== kodeIdx &&
          idx !== namaIdx &&
          idx !== kategoriIdx &&
          idx !== jenjangIdx &&
          idx !== guruIdx &&
          (h === "kodejurusan" || h === "referensijurusan")
      );

      if (
        kodeIdx === -1 ||
        namaIdx === -1 ||
        kategoriIdx === -1 ||
        jenjangIdx === -1 ||
        guruIdx === -1
      ) {
        setErrorMsg(
          'Header kolom wajib tidak lengkap. Pastikan file memiliki kolom "Kode", "Nama Mata Pelajaran", "Kategori / Kode Jurusan", "Jenjang", dan "Guru Pengampu".'
        );
        return;
      }

      const parsedRows = [];
      const parsedRefJurusanRows = [];

      for (let i = 1; i < nonEmptyRows.length; i++) {
        const r = nonEmptyRows[i];
        const getStr = (idx: number) =>
          idx !== -1 && r[idx] !== undefined && r[idx] !== null
            ? String(r[idx]).trim()
            : "";

        const kodeVal = getStr(kodeIdx);
        const namaVal = getStr(namaIdx);
        const katVal = getStr(kategoriIdx);
        const jenjangVal = getStr(jenjangIdx);
        const guruVal = getStr(guruIdx);

        if (kodeVal || namaVal || katVal || jenjangVal || guruVal) {
          parsedRows.push({
            rowNumber: i + 1,
            kode: kodeVal,
            nama: namaVal,
            kategoriJurusan: katVal,
            jenjang: jenjangVal,
            guruPengampu: guruVal,
          });
        }

        if (refJurusanIdx !== -1) {
          const refVal = getStr(refJurusanIdx);
          if (refVal) {
            parsedRefJurusanRows.push({
              rowNumber: i + 1,
              kodeJurusan: refVal,
            });
          }
        }
      }

      if (parsedRows.length === 0) {
        setErrorMsg("Tidak ada baris mata pelajaran yang ditemukan dalam file.");
        return;
      }

      const res = await fetch("/api/admin/subjects/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: parsedRows,
          refJurusanRows: parsedRefJurusanRows,
          mode: "validate",
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal memvalidasi data mata pelajaran");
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
        kode: r.kode,
        nama: r.nama,
        kategoriJurusan: r.kategoriJurusan,
        jenjang: r.jenjang,
        guruPengampu: r.guruPengampu,
      }));
      const payloadRefRows = validation.refJurusanRows
        .filter((r) => String(r.kodeJurusan || "").trim().length > 0)
        .map((r) => ({
          rowNumber: r.rowNumber,
          kodeJurusan: r.kodeJurusan,
        }));

      const res = await fetch("/api/admin/subjects/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: payloadRows,
          refJurusanRows: payloadRefRows,
          mode: "commit",
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.data?.rows) setValidation(json.data);
        throw new Error(
          json.message || "Gagal menyimpan data impor mata pelajaran"
        );
      }

      setCommitResult(json.data);
      setStep(3);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan data impor mata pelajaran"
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
              href="/admin/subjects"
              className="flex items-center gap-1 transition hover:text-blue-600"
            >
              <ArrowLeft className="size-3" /> Mata Pelajaran
            </Link>
            <span>/</span>
            <span className="text-blue-600">Impor Mapel Excel</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Impor Mata Pelajaran via Excel
          </h1>
          <p className="text-sm text-slate-500">
            Tambahkan mata pelajaran sekaligus menghubungkan guru pengampu
            berdasarkan Kode Guru 2 digit.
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
      <div className="grid grid-cols-3 gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
        {[
          { num: 1, label: "1. Unggah Berkas Excel" },
          { num: 2, label: "2. Pratinjau & Validasi" },
          { num: 3, label: "3. Selesai" },
        ].map((s) => (
          <div
            key={s.num}
            className={`flex items-center gap-2 rounded-xl px-3 py-2 font-semibold ${
              step === s.num
                ? "bg-blue-50 text-blue-700"
                : step > s.num
                  ? "bg-emerald-50 text-emerald-700"
                  : "text-slate-400"
            }`}
          >
            <span
              className={`grid size-5 place-items-center rounded-full text-[11px] font-bold ${
                step === s.num
                  ? "bg-blue-600 text-white"
                  : step > s.num
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-200 text-slate-500"
              }`}
            >
              {s.num}
            </span>
            <span>{s.label}</span>
          </div>
        ))}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="mt-0.5 size-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* STEP 1: Upload */}
      {step === 1 && (
        <div className="space-y-6">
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
              if (f) handleFileUpload(f);
            }}
            className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-12 text-center transition ${
              dragActive
                ? "border-blue-500 bg-blue-50/50"
                : "border-slate-300 bg-white hover:border-blue-400"
            }`}
          >
            <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-blue-50 text-blue-600">
              <FileSpreadsheet className="size-7" />
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Unggah File Excel Data Mata Pelajaran (.xlsx / .xls)
            </h2>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Gunakan template resmi agar kolom Kode, Nama Mata Pelajaran,
              Kategori / Kode Jurusan, Jenjang, dan Guru Pengampu (Kode Guru)
              terbaca dengan akurat.
            </p>
            <label className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700">
              <Upload className="size-4" />
              <span>{loading ? "Memvalidasi..." : "Pilih Berkas Excel"}</span>
              <input
                type="file"
                accept=".xlsx,.xls"
                disabled={loading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileUpload(f);
                  e.target.value = "";
                }}
                className="hidden"
              />
            </label>
          </div>

          <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-5 text-xs text-blue-900 space-y-2">
            <div className="flex items-center gap-2 font-bold">
              <Info className="size-4 text-blue-600" />
              <span>Aturan Penting Impor Mata Pelajaran</span>
            </div>
            <ul className="list-disc pl-5 space-y-1 text-blue-800">
              <li>
                <strong>Kategori / Kode Jurusan:</strong> Gunakan{" "}
                <code>Umum</code> untuk mapel umum (berlaku otomatis untuk
                seluruh jurusan), atau <strong>Kode Jurusan</strong> terdaftar
                (misal <code>PPLG</code>, <code>MPLB</code>, <code>TJKT</code>,{" "}
                <code>AKL</code>, <code>DKV</code>) untuk kategori{" "}
                <strong>Khusus Jurusan</strong>. Jangan gunakan nama panjang
                jurusan.
              </li>
              <li>
                <strong>Jenjang:</strong> Isi tingkat kelas yang berlaku:{" "}
                <code>10</code>, <code>11</code>, dan/atau <code>12</code>{" "}
                dipisahkan tanda koma (misal <code>10,11,12</code>,{" "}
                <code>11,12</code>, atau <code>12</code>).
              </li>
              <li>
                <strong>Guru Pengampu:</strong> Masukkan satu atau lebih{" "}
                <strong>Kode Guru 2 digit</strong> dipisahkan tanda koma (misal{" "}
                <code>88,91,04</code>). Angka 0 di depan dipertahankan.
              </li>
              <li>
                <strong>Asosiasi Awal Saja:</strong> Impor ini menghubungkan
                mata pelajaran dengan guru pengampu tanpa menetapkan rombel
                otomatis. Penetapan rombel tetap dilakukan di menu{" "}
                <strong>Penugasan Mapel</strong>.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* STEP 2: Preview & Validation */}
      {step === 2 && validation && (
        <div className="space-y-6">
          {/* Summary cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Total Mapel
                </span>
                <BookOpen className="size-4 text-slate-400" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900">
                {validation.totalRows}
              </div>
              <div className="text-[11px] text-slate-500">
                {validation.validRows} valid • {validation.invalidRows} error
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Mapel Siap Impor
                </span>
                <CheckCircle2 className="size-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-emerald-700">
                {validation.validRows}
              </div>
              <div className="text-[11px] text-slate-500">
                Data mapel &amp; jurusan valid
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Asosiasi Guru
                </span>
                <Users className="size-4 text-blue-600" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-blue-700">
                {validation.totalAssociations}
              </div>
              <div className="text-[11px] text-slate-500">
                Tautan guru–mapel (belum ada rombel)
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Status Validasi
                </span>
                {validation.canCommit ? (
                  <CheckCircle2 className="size-4 text-emerald-600" />
                ) : (
                  <XCircle className="size-4 text-rose-600" />
                )}
              </div>
              <div
                className={`mt-2 text-lg font-extrabold ${
                  validation.canCommit ? "text-emerald-700" : "text-rose-700"
                }`}
              >
                {validation.canCommit ? "Siap Disimpan" : "Perlu Perbaikan"}
              </div>
              <div className="text-[11px] text-slate-500">
                {validation.refJurusanTotal > 0
                  ? `Ref. Jurusan: ${validation.refJurusanTotal - validation.refJurusanInvalid}/${validation.refJurusanTotal} valid`
                  : "Tanpa tabel referensi opsional"}
              </div>
            </div>
          </div>

          {!validation.canCommit && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">
                  Impor belum dapat dikonfirmasi karena terdapat{" "}
                  {validation.invalidRows} baris mapel tidak valid
                  {validation.refJurusanInvalid > 0
                    ? ` dan ${validation.refJurusanInvalid} kode referensi jurusan tidak valid`
                    : ""}
                  .
                </p>
                <p className="mt-0.5 text-amber-800">
                  Klik sel yang ditandai merah pada tabel di bawah untuk langsung
                  memperbaiki data, atau unggah ulang file Excel Anda.
                </p>
              </div>
            </div>
          )}

          {/* Row-level validation table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-3">
                <h2 className="text-sm font-bold text-slate-900">
                  Pratinjau &amp; Validasi Mata Pelajaran ({displayedRows.length})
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
                    <th className="px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Nama Mata Pelajaran</th>
                    <th className="px-4 py-3">Kategori / Jurusan</th>
                    <th className="px-4 py-3">Jenjang</th>
                    <th className="px-4 py-3">Guru Pengampu (Kode)</th>
                    <th className="px-4 py-3">Guru Terpetakan</th>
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
                      <td
                        className="px-3 py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={r.kode}
                          placeholder={r.fieldErrors.kode ? "KODE" : ""}
                          title={r.fieldErrors.kode || undefined}
                          onFocus={(e) => {
                            editSnapshotRef.current = e.currentTarget.value;
                          }}
                          onChange={(e) =>
                            handleCellChange(
                              r.rowNumber,
                              "kode",
                              e.target.value.toUpperCase()
                            )
                          }
                          onBlur={() => {
                            if (needsServerValidation && validation) {
                              void revalidateWithServer(
                                validation.rows,
                                validation.refJurusanRows
                              );
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            } else if (e.key === "Escape") {
                              handleCellChange(
                                r.rowNumber,
                                "kode",
                                editSnapshotRef.current
                              );
                              e.currentTarget.blur();
                            }
                          }}
                          className={`w-full min-w-[80px] rounded-md px-2 py-1 font-mono text-xs font-bold uppercase transition ${
                            r.fieldErrors.kode
                              ? "border border-rose-300 bg-rose-50/80 text-rose-700 focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent text-blue-700 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>
                      <td
                        className="px-3 py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={r.nama}
                          placeholder={r.fieldErrors.nama ? "Wajib diisi" : ""}
                          title={r.fieldErrors.nama || undefined}
                          onFocus={(e) => {
                            editSnapshotRef.current = e.currentTarget.value;
                          }}
                          onChange={(e) =>
                            handleCellChange(r.rowNumber, "nama", e.target.value)
                          }
                          onBlur={() => {
                            if (needsServerValidation && validation) {
                              void revalidateWithServer(
                                validation.rows,
                                validation.refJurusanRows
                              );
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            } else if (e.key === "Escape") {
                              handleCellChange(
                                r.rowNumber,
                                "nama",
                                editSnapshotRef.current
                              );
                              e.currentTarget.blur();
                            }
                          }}
                          className={`w-full min-w-[160px] rounded-md px-2 py-1 text-xs font-semibold transition ${
                            r.fieldErrors.nama
                              ? "border border-rose-300 bg-rose-50/80 text-rose-700 focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent text-slate-900 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>
                      <td
                        className="px-3 py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={r.kategoriJurusan}
                          placeholder={
                            r.fieldErrors.kategoriJurusan ? "Umum / PPLG" : ""
                          }
                          title={r.fieldErrors.kategoriJurusan || undefined}
                          onFocus={(e) => {
                            editSnapshotRef.current = e.currentTarget.value;
                          }}
                          onChange={(e) =>
                            handleCellChange(
                              r.rowNumber,
                              "kategoriJurusan",
                              e.target.value
                            )
                          }
                          onBlur={() => {
                            if (needsServerValidation && validation) {
                              void revalidateWithServer(
                                validation.rows,
                                validation.refJurusanRows
                              );
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            } else if (e.key === "Escape") {
                              handleCellChange(
                                r.rowNumber,
                                "kategoriJurusan",
                                editSnapshotRef.current
                              );
                              e.currentTarget.blur();
                            }
                          }}
                          className={`w-full min-w-[120px] rounded-md px-2 py-1 text-xs font-semibold transition ${
                            r.fieldErrors.kategoriJurusan
                              ? "border border-rose-300 bg-rose-50/80 text-rose-700 focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent text-slate-800 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                        {!r.fieldErrors.kategoriJurusan && r.category && (
                          <div className="mt-1 flex flex-wrap items-center gap-1 px-2">
                            <span
                              className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                r.category === "Umum"
                                  ? "bg-slate-100 text-slate-700"
                                  : "bg-purple-50 text-purple-700 border border-purple-200"
                              }`}
                            >
                              {r.category}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {r.category === "Umum"
                                ? "Semua Jurusan"
                                : r.departmentCode || r.departmentName || "-"}
                            </span>
                          </div>
                        )}
                      </td>
                      <td
                        className="px-3 py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={r.jenjang}
                          placeholder={
                            r.fieldErrors.jenjang ? "10,11,12" : ""
                          }
                          title={r.fieldErrors.jenjang || undefined}
                          onFocus={(e) => {
                            editSnapshotRef.current = e.currentTarget.value;
                          }}
                          onChange={(e) =>
                            handleCellChange(
                              r.rowNumber,
                              "jenjang",
                              e.target.value
                            )
                          }
                          onBlur={() => {
                            if (needsServerValidation && validation) {
                              void revalidateWithServer(
                                validation.rows,
                                validation.refJurusanRows
                              );
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            } else if (e.key === "Escape") {
                              handleCellChange(
                                r.rowNumber,
                                "jenjang",
                                editSnapshotRef.current
                              );
                              e.currentTarget.blur();
                            }
                          }}
                          className={`w-full min-w-[95px] rounded-md px-2 py-1 font-mono text-xs transition ${
                            r.fieldErrors.jenjang
                              ? "border border-rose-300 bg-rose-50/80 font-semibold text-rose-700 focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                        {!r.fieldErrors.jenjang &&
                          r.applicableGrades.length > 0 && (
                            <div className="mt-1 px-2">
                              <span className="inline-flex rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                                {formatApplicableGradesLabel(r.applicableGrades)}
                              </span>
                            </div>
                          )}
                      </td>
                      <td
                        className="px-3 py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={r.guruPengampu}
                          placeholder={
                            r.fieldErrors.guruPengampu ? "88,91,04" : ""
                          }
                          title={r.fieldErrors.guruPengampu || undefined}
                          onFocus={(e) => {
                            editSnapshotRef.current = e.currentTarget.value;
                          }}
                          onChange={(e) =>
                            handleCellChange(
                              r.rowNumber,
                              "guruPengampu",
                              e.target.value
                            )
                          }
                          onBlur={() => {
                            if (needsServerValidation && validation) {
                              void revalidateWithServer(
                                validation.rows,
                                validation.refJurusanRows
                              );
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            } else if (e.key === "Escape") {
                              handleCellChange(
                                r.rowNumber,
                                "guruPengampu",
                                editSnapshotRef.current
                              );
                              e.currentTarget.blur();
                            }
                          }}
                          className={`w-full min-w-[120px] rounded-md px-2 py-1 font-mono text-xs transition ${
                            r.fieldErrors.guruPengampu
                              ? "border border-rose-300 bg-rose-50/80 font-semibold text-rose-700 focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent text-slate-700 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {r.resolvedTeachers.length > 0 ? (
                            r.resolvedTeachers.map((t) => (
                              <span
                                key={t.id}
                                className="inline-flex rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
                              >
                                {t.label}
                              </span>
                            ))
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {r.isValid ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="size-3.5" /> Valid
                          </span>
                        ) : (
                          <div className="space-y-0.5 text-[11px] text-rose-700">
                            {r.errors.map((err, eIdx) => (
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

          {/* Optional Jurusan Reference Table Preview (if present in uploaded file) */}
          {validation.refJurusanRows.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="border-b border-slate-100 px-5 py-3.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Tabel Referensi Kode Jurusan Opsional (
                  {validation.refJurusanRows.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Hanya untuk referensi; seluruh kode tetap divalidasi terhadap
                  database jurusan Learnix.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Baris</th>
                      <th className="px-4 py-2.5">Kode Jurusan</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {validation.refJurusanRows.map((ref) => (
                      <tr
                        key={ref.rowNumber}
                        className={ref.isValid ? "" : "bg-rose-50/50"}
                      >
                        <td className="px-4 py-2 font-mono text-slate-500">
                          #{ref.rowNumber}
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={ref.kodeJurusan}
                            onChange={(e) =>
                              handleRefCellChange(
                                ref.rowNumber,
                                e.target.value.toUpperCase()
                              )
                            }
                            onBlur={() => {
                              if (needsServerValidation && validation) {
                                void revalidateWithServer(
                                  validation.rows,
                                  validation.refJurusanRows
                                );
                              }
                            }}
                            className={`w-40 rounded-md px-2 py-1 font-mono text-xs font-semibold uppercase ${
                              ref.isValid
                                ? "border border-transparent bg-transparent text-slate-800 hover:border-slate-300 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                                : "border border-rose-300 bg-rose-50/80 text-rose-700 focus:outline-rose-500"
                            }`}
                          />
                        </td>
                        <td className="px-4 py-2">
                          {ref.isValid ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="size-3.5" /> Terdaftar
                            </span>
                          ) : (
                            <span className="text-rose-700">{ref.error}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Action bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setStep(1);
                setValidation(null);
                setErrorMsg(null);
              }}
            >
              Unggah Ulang File
            </Button>

            <Button
              type="button"
              onClick={handleConfirmCommit}
              disabled={
                loading ||
                revalidating ||
                needsServerValidation ||
                !validation.canCommit
              }
              className="bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {loading
                ? "Menyimpan..."
                : `Konfirmasi & Impor ${validation.validRows} Mapel`}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: Done */}
      {step === 3 && commitResult && (
        <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-xs space-y-5">
          <div className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="size-9" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Impor Mata Pelajaran Selesai!
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Data mata pelajaran dan asosiasi guru pengampu telah disimpan.
              Silakan lanjutkan pengaturan rombel di menu Penugasan Mapel.
            </p>
          </div>

          <div className="mx-auto grid max-w-xl grid-cols-3 gap-3 text-left">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-400">
                Mapel Diimpor
              </div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-700">
                {commitResult.importedSubjectsCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-400">
                Asosiasi Guru
              </div>
              <div className="mt-1 text-2xl font-extrabold text-blue-700">
                {commitResult.createdAssociationsCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold uppercase text-slate-400">
                Ditolak / Lewati
              </div>
              <div className="mt-1 text-2xl font-extrabold text-slate-700">
                {commitResult.skippedOrRejectedCount}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              href="/admin/teacher-assignments"
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700"
            >
              Buka Penugasan Mapel
            </Link>
            <Link
              href="/admin/subjects"
              className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Lihat Daftar Mapel
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
