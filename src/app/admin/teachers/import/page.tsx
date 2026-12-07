"use client";

import { useState } from "react";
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
import type { TeacherImportValidationSummary } from "@/lib/admin-excel";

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
      const nipIdx = findColIndex("nip", "nomorindukpegawai");
      const mapelIdx = findColIndex(
        "matapelajaran",
        "mapel",
        "subject",
        "bidangstudi"
      );
      const walasIdx = findColIndex("walikelasopsional", "walikelas", "homeroom");

      if (namaIdx === -1 || nipIdx === -1 || mapelIdx === -1) {
        setErrorMsg(
          'Header kolom wajib tidak lengkap. Pastikan file memiliki kolom "Nama Guru", "NIP", dan "Mata Pelajaran" (serta "Wali Kelas (Opsional)").'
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
                  Perbaiki kesalahan pada file Excel Anda lalu unggah ulang
                  untuk mencegah data sebagian atau duplikat tersimpan.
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
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Detail Validasi Per Baris ({displayedRows.length})
                </h2>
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
                      <td
                        className={`px-4 py-3 font-semibold ${
                          r.fieldErrors.namaGuru
                            ? "text-rose-700"
                            : "text-slate-900"
                        }`}
                      >
                        {r.namaGuru || "—"}
                      </td>
                      <td
                        className={`px-4 py-3 font-mono ${
                          r.fieldErrors.nip ? "text-rose-700" : "text-slate-700"
                        }`}
                      >
                        {r.nip || "—"}
                      </td>
                      <td
                        className={`px-4 py-3 ${
                          r.fieldErrors.mataPelajaran
                            ? "font-semibold text-rose-700"
                            : "text-slate-800"
                        }`}
                      >
                        {r.mataPelajaran || "—"}
                      </td>
                      <td
                        className={`px-4 py-3 ${
                          r.fieldErrors.waliKelas
                            ? "font-semibold text-rose-700"
                            : "text-slate-700"
                        }`}
                      >
                        {r.waliKelas || "—"}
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
              disabled={!validation.canCommit || loading}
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
