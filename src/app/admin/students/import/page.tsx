"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Upload,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  HelpCircle,
  Filter,
  ChevronDown,
  AlertCircle,
  X,
} from "lucide-react";
import { Button, Spinner } from "@/components/ui";
import * as XLSX from "xlsx";
import {
  cleanStudentIdentifier,
  validateStudentImportRow,
  type StudentImportDepartmentRef,
} from "@/lib/student-import-validation";

interface PreviewRow {
  index: number;
  name: string;
  nis: string;
  nisn: string;
  kelas: string;
  jurusan: string;
  rombel: string;
  kelamin: string;
  tempatLahir: string;
  tanggalLahir: string;
  status: "VALID" | "ERROR";
  isValid: boolean;
  isExistingStudent?: boolean;
  hasExistingEnrollmentInTargetYear?: boolean;
  existingEnrollmentClassName?: string | null;
  errors: string[];
  fieldErrors: {
    name?: string;
    nis?: string;
    nisn?: string;
    kelas?: string;
    jurusan?: string;
    rombel?: string;
    kelamin?: string;
    tempatLahir?: string;
    tanggalLahir?: string;
  };
}

function formatToDMY(val: unknown): string {
  if (!val) return "";
  if (val instanceof Date) {
    const d = String(val.getDate()).padStart(2, "0");
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const y = val.getFullYear();
    return `${d}/${m}/${y}`;
  }
  if (typeof val === "number" && val > 20000 && val < 60000) {
    const date = new Date((val - (25567 + 2)) * 86400 * 1000);
    const d = String(date.getDate()).padStart(2, "0");
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const y = date.getFullYear();
    return `${d}/${m}/${y}`;
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split("-");
    return `${d}/${m}/${y}`;
  }
  return str;
}

const FIELD_NAMES_ID: Record<string, string> = {
  name: "namasiswa",
  nis: "nis",
  nisn: "nisn",
  kelas: "kelas",
  jurusan: "jurusan",
  rombel: "rombel",
  kelamin: "kelamin",
  tempatLahir: "tempatlahir",
  tanggalLahir: "tanggallahir",
};

function validateRowData(
  r: {
    name: string;
    nis: string;
    nisn: string;
    kelas: string;
    jurusan: string;
    rombel: string;
    kelamin: string;
    tempatLahir: string;
    tanggalLahir: string;
  },
  otherRows?: Array<{ index: number; name: string; nis: string; nisn: string }>,
  validDepartments?: StudentImportDepartmentRef[]
) {
  return validateStudentImportRow(r, { otherRows, validDepartments });
}

export default function AdminImportStudentsPage() {
  const router = useRouter();

  // Wizard step: 1 (Upload), 2 (Preview & Validate), 3 (Complete)
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [loading, setLoading] = useState(false);
  const [filterOnlyErrors, setFilterOnlyErrors] = useState(false);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [validDepartments, setValidDepartments] = useState<StudentImportDepartmentRef[]>([]);
  const [validCount, setValidCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [showErrorAlertModal, setShowErrorAlertModal] = useState(false);
  const [serverErrorMsg, setServerErrorMsg] = useState<string | null>(null);

  // Drag state
  const [dragActive, setDragActive] = useState(false);

  // Academic Year destination state
  const [academicYears, setAcademicYears] = useState<
    Array<{ _id: string; name: string; semester: "Ganjil" | "Genap"; isActive: boolean; status?: string }>
  >([]);
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState<string>("");
  const [existingStudentCount, setExistingStudentCount] = useState(0);
  const [conflictingEnrollmentCount, setConflictingEnrollmentCount] = useState(0);
  const [confirmExistingUpdates, setConfirmExistingUpdates] = useState(false);
  const [targetYearLabel, setTargetYearLabel] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/academic-years");
        const json = await res.json();
        if (cancelled || !json.success) return;
        const list = json.data || [];
        setAcademicYears(list);
        const active = list.find((y: { isActive: boolean }) => y.isActive) || list[0];
        if (active) setSelectedAcademicYearId(String(active._id));
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Template generators matching required format
  function downloadTemplate(type: "csv" | "xlsx") {
    if (type === "xlsx") {
      const templateData = [
        ["name", "nis", "nisn", "kelas", "jurusan", "rombel", "kelamin", "tempatLahir", "TanggalLahir"],
        ["Ahmad Dahlan", "102410001", "0102938475", "XII", "PPLG", "2", "Laki-laki", "Yogyakarta", "29/02/2000"],
        ["Siti Nurbaya", "102410002", "0098273651", "XI", "PPLG", "1", "Perempuan", "Padang", "20/08/2008"],
        ["Bambang Pamungkas", "102410003", "0092837465", "XII", "PPLG", "2", "Laki-laki", "Salatiga", "15/11/2007"],
        ["Raden Ajeng Kartini", "102410004", "0083746592", "X", "PPLG", "1", "Perempuan", "Jepara", "21/04/2009"],
      ];
      const ws = XLSX.utils.aoa_to_sheet(templateData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Template Siswa");
      XLSX.writeFile(wb, "template_impor_siswa_learnix.xlsx");
    } else {
      const csvContent =
        "name;nis;nisn;kelas;jurusan;rombel;kelamin;tempatLahir;TanggalLahir\n" +
        "Ahmad Dahlan;102410001;0102938475;XII;PPLG;2;Laki-laki;Yogyakarta;29/02/2000\n" +
        "Siti Nurbaya;102410002;0098273651;XI;PPLG;1;Perempuan;Padang;20/08/2008\n" +
        "Bambang Pamungkas;102410003;0092837465;XII;PPLG;2;Laki-laki;Salatiga;15/11/2007\n" +
        "Raden Ajeng Kartini;102410004;0083746592;X;PPLG;1;Perempuan;Jepara;21/04/2009\n";

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "template_impor_siswa_learnix.csv");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  }

  async function handleFileUpload(file: File) {
    setLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array", cellDates: true });
      const firstSheetName = wb.SheetNames[0];
      const ws = wb.Sheets[firstSheetName];
      const rawData = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" }) as unknown[][];

      if (!rawData || rawData.length < 2) {
        alert("File kosong atau tidak memiliki baris data setelah baris header.");
        setLoading(false);
        return;
      }

      // Check if semicolon-separated CSV parsed into a single column
      let processedRows = rawData;
      if (
        processedRows.length > 0 &&
        processedRows[0].length === 1 &&
        typeof processedRows[0][0] === "string" &&
        processedRows[0][0].includes(";")
      ) {
        processedRows = processedRows.map((row) =>
          typeof row[0] === "string" ? row[0].split(";") : row
        );
      }

      // Filter out completely empty trailing lines (e.g. ;;;;;;;;;;;)
      processedRows = processedRows.filter((row) =>
        row.some((cell) => cell !== undefined && cell !== null && cell.toString().trim().length > 0)
      );

      if (processedRows.length < 2) {
        alert("File tidak memiliki baris data setelah header.");
        setLoading(false);
        return;
      }

      // Parse header row
      const headerCells = processedRows[0].map((h) =>
        (h || "").toString().toLowerCase().replace(/[\s_-]/g, "")
      );

      const findColIndex = (...aliases: string[]) => {
        for (const alias of aliases) {
          const exactIdx = headerCells.findIndex((h: string) => h === alias);
          if (exactIdx !== -1) return exactIdx;
        }
        for (const alias of aliases) {
          const idx = headerCells.findIndex((h: string) => {
            if (alias === "nis" && h.includes("nisn")) return false;
            return h.includes(alias);
          });
          if (idx !== -1) return idx;
        }
        return -1;
      };

      const nameIdx = findColIndex("name", "nama", "namalengkap");
      const nisIdx = findColIndex("nis", "nomorinduk");
      const nisnIdx = findColIndex("nisn", "nomorinduksiswanasional");
      const kelasIdx = findColIndex("kelas", "tingkat", "grade");
      const jurusanIdx = findColIndex("jurusan", "department", "kejuruan", "dept");
      const rombelIdx = findColIndex("rombel", "parallel", "paralel");
      const kelaminIdx = findColIndex("kelamin", "gender", "jeniskelamin");
      const tempatLahirIdx = findColIndex("tempatlahir", "tempat", "birthplace");
      const tanggalLahirIdx = findColIndex("tanggallahir", "tanggal", "birthdate", "tgl");

      const parsedRows: Array<{
        name: string;
        nis: string;
        nisn: string;
        kelas: string;
        jurusan: string;
        rombel: string;
        kelamin: string;
        tempatLahir: string;
        tanggalLahir: string;
      }> = [];

      for (let i = 1; i < processedRows.length; i++) {
        const row = processedRows[i];
        const getVal = (idx: number) => {
          if (idx !== -1 && row[idx] !== undefined && row[idx] !== null) {
            const raw = row[idx];
            if (typeof raw === "number") {
              return Number.isInteger(raw) ? raw.toFixed(0) : raw.toString();
            }
            return raw.toString();
          }
          return "";
        };

        const rawKelas = getVal(kelasIdx).toString().trim();
        let normalizedKelas = rawKelas.toUpperCase();
        if (normalizedKelas === "10") normalizedKelas = "X";
        else if (normalizedKelas === "11") normalizedKelas = "XI";
        else if (normalizedKelas === "12") normalizedKelas = "XII";

        const rawKelamin = getVal(kelaminIdx).toString().trim();
        let normalizedKelamin = rawKelamin;
        const lowerKelamin = rawKelamin.toLowerCase();
        if (lowerKelamin === "laki-laki" || lowerKelamin === "l" || lowerKelamin === "pria" || lowerKelamin === "male") {
          normalizedKelamin = "Laki-laki";
        } else if (lowerKelamin === "perempuan" || lowerKelamin === "p" || lowerKelamin === "wanita" || lowerKelamin === "female") {
          normalizedKelamin = "Perempuan";
        }

        const cleanNisVal = cleanStudentIdentifier(getVal(nisIdx));
        const cleanNisnVal = cleanStudentIdentifier(getVal(nisnIdx));

        parsedRows.push({
          name: getVal(nameIdx).toString().trim(),
          nis: cleanNisVal,
          nisn: cleanNisnVal,
          kelas: normalizedKelas,
          jurusan: getVal(jurusanIdx).toString().trim().toUpperCase(),
          rombel: getVal(rombelIdx).toString().trim(),
          kelamin: normalizedKelamin,
          tempatLahir: getVal(tempatLahirIdx).toString().trim(),
          tanggalLahir: formatToDMY(getVal(tanggalLahirIdx)),
        });
      }

      // Call server validation API
      if (!selectedAcademicYearId) {
        alert("Pilih Tahun Ajaran Tujuan terlebih dahulu sebelum mengunggah berkas.");
        setLoading(false);
        return;
      }

      const res = await fetch("/api/admin/students/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: parsedRows,
          mode: "validate",
          academicYearId: selectedAcademicYearId,
        }),
      });

      const json = await res.json();
      if (json.success) {
        setRows(json.data.rows);
        setValidDepartments(json.data.validDepartments || []);
        setValidCount(json.data.validCount);
        setErrorCount(json.data.errorCount);
        setExistingStudentCount(json.data.existingStudentCount || 0);
        setConflictingEnrollmentCount(json.data.conflictingEnrollmentCount || 0);
        setConfirmExistingUpdates(false);
        setTargetYearLabel(json.data.targetAcademicYear?.label || "");
        setStep(2);
      } else {
        alert(json.message || "Gagal memproses validasi berkas.");
      }
    } catch (err) {
      console.error("Gagal membaca berkas:", err);
      alert("Terjadi kesalahan saat membaca berkas. Pastikan file menggunakan format Excel atau CSV yang valid.");
    } finally {
      setLoading(false);
    }
  }

  // Cell edit in preview table with instant dynamic re-validation
  function handleCellChange(index: number, field: keyof PreviewRow, val: string) {
    setRows((prev) => {
      const updated = prev.map((r) => {
        if (r.index === index) {
          let cleanVal = val;
          // Auto-normalize kelas if typed as 10/11/12
          if (field === "kelas") {
            const upper = val.trim().toUpperCase();
            if (upper === "10") cleanVal = "X";
            else if (upper === "11") cleanVal = "XI";
            else if (upper === "12") cleanVal = "XII";
            else cleanVal = upper;
          }

          return { ...r, [field]: cleanVal };
        }
        return r;
      });

      // Recalculate validation for all rows with inter-row uniqueness check
      const revalidated = updated.map((r) => {
        const otherRows = updated.filter((o) => o.index !== r.index);
        const validation = validateRowData(r, otherRows, validDepartments);
        return {
          ...r,
          isValid: validation.isValid,
          status: validation.status,
          errors: validation.errors,
          fieldErrors: validation.fieldErrors,
        };
      });

      // Recalculate summary counts
      const valid = revalidated.filter((r) => r.isValid).length;
      setValidCount(valid);
      setErrorCount(revalidated.length - valid);

      return revalidated;
    });
  }

  async function handleCommitImport() {
    if (errorCount > 0) {
      setServerErrorMsg(null);
      setShowErrorAlertModal(true);
      return;
    }

    setLoading(true);
    try {
      const validRows = rows.filter((r) => r.isValid);
      if (validRows.length === 0) {
        alert("Tidak ada baris siswa yang berstatus VALID untuk disimpan.");
        setLoading(false);
        return;
      }

      if (conflictingEnrollmentCount > 0 && !confirmExistingUpdates) {
        setServerErrorMsg(
          "Sebagian siswa sudah memiliki penempatan pada tahun ajaran tujuan. Centang kotak konfirmasi pembaruan penempatan terlebih dahulu."
        );
        setShowErrorAlertModal(true);
        setLoading(false);
        return;
      }

      const res = await fetch("/api/admin/students/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: validRows,
          mode: "commit",
          academicYearId: selectedAcademicYearId,
          confirmExistingUpdates,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setStep(3);
      } else {
        if (Array.isArray(json.data?.rows)) {
          const serverRowMap = new Map<number, PreviewRow>(
            (json.data.rows as PreviewRow[]).map((sr) => [sr.index, sr])
          );
          setRows((prev) => {
            const merged = prev.map((existing) => {
              const serverRow = serverRowMap.get(existing.index);
              if (!serverRow) return existing;
              return {
                ...existing,
                isValid: serverRow.isValid,
                status: serverRow.status,
                errors: serverRow.errors || [],
                fieldErrors: serverRow.fieldErrors || {},
              };
            });
            const nextValid = merged.filter((r) => r.isValid).length;
            setValidCount(nextValid);
            setErrorCount(merged.length - nextValid);
            return merged;
          });
        }
        setServerErrorMsg(json.message || "Gagal menyimpan data impor.");
        setShowErrorAlertModal(true);
      }
    } catch {
      alert("Terjadi kesalahan saat menyimpan data ke sistem.");
    } finally {
      setLoading(false);
    }
  }

  const displayedRows = filterOnlyErrors ? rows.filter((r) => !r.isValid) : rows;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Header & Breadcrumb */}
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
          <Link href="/admin/students" className="hover:text-blue-600 transition flex items-center gap-1">
            <ArrowLeft className="size-3" /> Manajemen Siswa
          </Link>
          <span>/</span>
          <span className="text-blue-600">Impor Data Siswa</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mt-1">Impor Massal Data Siswa</h1>
        <p className="text-xs text-slate-500">
          Unggah data siswa menggunakan format Excel (.xlsx) atau CSV dengan validasi otomatis sesuai standar kurikulum.
        </p>
      </div>

      {/* Stepper */}
      <div className="flex items-center justify-center gap-4 border-b border-slate-200 pb-5">
        <div className={`flex items-center gap-2 text-sm font-semibold ${step >= 1 ? "text-blue-600" : "text-slate-400"}`}>
          <div className={`flex size-7 items-center justify-center rounded-full text-xs ${step >= 1 ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-600"}`}>
            1
          </div>
          <span>Unggah Berkas</span>
        </div>
        <div className="h-0.5 w-12 bg-slate-200" />
        <div className={`flex items-center gap-2 text-sm font-semibold ${step >= 2 ? "text-blue-600" : "text-slate-400"}`}>
          <div className={`flex size-7 items-center justify-center rounded-full text-xs ${step >= 2 ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-600"}`}>
            2
          </div>
          <span>Pratinjau & Validasi</span>
        </div>
        <div className="h-0.5 w-12 bg-slate-200" />
        <div className={`flex items-center gap-2 text-sm font-semibold ${step >= 3 ? "text-blue-600" : "text-slate-400"}`}>
          <div className={`flex size-7 items-center justify-center rounded-full text-xs ${step >= 3 ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-600"}`}>
            3
          </div>
          <span>Selesai</span>
        </div>
      </div>

      {/* Step 1: Upload File */}
      {step === 1 && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-bold text-slate-800">Langkah 1: Pilih Tahun Ajaran &amp; Unggah Berkas</h2>
              <p className="text-xs text-slate-500 mt-1">
                Pilih Tahun Ajaran Tujuan terlebih dahulu, lalu unggah file Excel/CSV menggunakan template standar (tanpa perlu menambahkan kolom Tahun Ajaran di setiap baris).
              </p>

              <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  Tahun Ajaran Tujuan *
                </label>
                <select
                  value={selectedAcademicYearId}
                  onChange={(e) => setSelectedAcademicYearId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:outline-hidden"
                >
                  <option value="">-- Pilih Tahun Ajaran Tujuan --</option>
                  {academicYears.map((ay) => (
                    <option key={ay._id} value={ay._id}>
                      {ay.name} - Semester {ay.semester} ({ay.isActive ? "Aktif" : ay.status || "Arsip"})
                    </option>
                  ))}
                </select>
              </div>

              {/* Drag & Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                    handleFileUpload(e.dataTransfer.files[0]);
                  }
                }}
                className={`mt-6 flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-10 text-center transition ${
                  dragActive ? "border-blue-500 bg-blue-50/50" : "border-slate-200 bg-slate-50/50 hover:bg-slate-50"
                }`}
              >
                <div className="flex size-14 items-center justify-center rounded-full bg-blue-100 text-blue-600">
                  <Upload className="size-7" />
                </div>
                <h3 className="mt-4 font-semibold text-slate-800">
                  Seret & Lepas File di Sini
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Mendukung file Microsoft Excel (.xlsx, .xls) dan Comma/Semicolon Separated Values (.csv)
                </p>

                <label className="mt-5 cursor-pointer rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 shadow-xs transition">
                  {loading ? (
                    <span className="flex items-center gap-1.5">
                      <Spinner size="sm" /> Memproses...
                    </span>
                  ) : (
                    "PILIH BERKAS"
                  )}
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    disabled={loading}
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        handleFileUpload(e.target.files[0]);
                      }
                    }}
                  />
                </label>
              </div>

              {/* Validation Notes */}
              <div className="mt-6 grid gap-3 sm:grid-cols-2 text-xs text-slate-600">
                <div className="rounded-lg border border-slate-100 bg-slate-50 p-3.5">
                  <div className="font-semibold text-slate-800">Ketentuan Tipe Data</div>
                  <p className="text-slate-500 mt-0.5">
                    <strong>Kelas:</strong> Menggunakan salah satu dari <code>X</code>, <code>XI</code>, <code>XII</code>.<br />
                    <strong>Tanggal Lahir:</strong> Menggunakan format hari-bulan-tahun (contoh: <code>29/02/2000</code>).
                  </p>
                </div>
                <div className="rounded-lg border border-amber-100 bg-amber-50/60 p-3.5">
                  <div className="font-semibold text-amber-900">Validasi NIS & NISN Unik</div>
                  <p className="text-amber-700 mt-0.5">
                    NIS wajib 9 digit angka dan NISN wajib 10 digit angka. Tempat lahir harus berupa teks (tidak boleh angka). Kolom Jenis Kelamin harus berupa <code>Laki-laki</code> atau <code>Perempuan</code>.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Help Box */}
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2 font-bold text-slate-800 text-sm">
                <HelpCircle className="size-4 text-blue-600" />
                <span>Template Resmi Impor</span>
              </div>
              <p className="text-xs text-slate-500">
                Unduh template resmi berikut untuk memastikan nama kolom dan tipe data sesuai standar sistem.
              </p>

              <div className="space-y-2">
                <button
                  onClick={() => downloadTemplate("xlsx")}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 p-3 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  <div className="flex items-center gap-2.5">
                    <FileSpreadsheet className="size-5 text-emerald-600" />
                    <div>
                      <div>Template Excel (.xlsx)</div>
                      <div className="text-[11px] font-normal text-slate-400">Paling direkomendasikan</div>
                    </div>
                  </div>
                  <ArrowRight className="size-4 text-slate-400" />
                </button>

                <button
                  onClick={() => downloadTemplate("csv")}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 p-3 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  <div className="flex items-center gap-2.5">
                    <FileText className="size-5 text-blue-600" />
                    <div>
                      <div>Template CSV (.csv)</div>
                      <div className="text-[11px] font-normal text-slate-400">Format pemisah titik-koma</div>
                    </div>
                  </div>
                  <ArrowRight className="size-4 text-slate-400" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Preview & Validation (Matching Mockup Screenshot) */}
      {step === 2 && (
        <div className="space-y-6">
          {/* Summary Badges & Filter Bar */}
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs text-center min-w-[100px]">
                <div className="text-[10px] font-semibold text-slate-400 uppercase">TOTAL BARIS</div>
                <div className="text-lg font-bold text-slate-800">{rows.length}</div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 shadow-xs text-center min-w-[100px]">
                <div className="text-[10px] font-semibold text-emerald-600 uppercase">DATA VALID</div>
                <div className="text-lg font-bold text-emerald-700">{validCount}</div>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 shadow-xs text-center min-w-[100px]">
                <div className="text-[10px] font-semibold text-rose-600 uppercase">BUTUH PERBAIKAN</div>
                <div className="text-lg font-bold text-rose-700">{errorCount}</div>
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 shadow-xs text-center min-w-[120px]">
                <div className="text-[10px] font-semibold text-blue-600 uppercase">AKUN TERDAFTAR</div>
                <div className="text-lg font-bold text-blue-700">{existingStudentCount}</div>
              </div>
              {targetYearLabel && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 shadow-xs">
                  <div className="text-[10px] font-semibold text-slate-400 uppercase">TAHUN AJARAN TUJUAN</div>
                  <div className="text-xs font-bold text-slate-800">{targetYearLabel}</div>
                </div>
              )}

              <button
                onClick={() => setFilterOnlyErrors(!filterOnlyErrors)}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  filterOnlyErrors
                    ? "border-rose-400 bg-rose-50 text-rose-700"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Filter className="size-3.5" />
                {filterOnlyErrors ? "Tampilkan Semua Baris" : "Filter Hanya Error"}
              </button>
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900 max-w-md">
              <strong>Koreksi Data Langsung:</strong> Klik pada sel yang berbingkai merah untuk mengoreksi data secara langsung di tabel. Status baris akan otomatis diperbarui.
            </div>
          </div>

          {conflictingEnrollmentCount > 0 && (
            <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmExistingUpdates}
                onChange={(e) => setConfirmExistingUpdates(e.target.checked)}
                className="mt-0.5 rounded border-amber-400"
              />
              <span>
                <strong>Konfirmasi Penempatan Ganda ({conflictingEnrollmentCount} siswa):</strong> Sebagian siswa sudah memiliki penempatan pada tahun ajaran <strong>{targetYearLabel}</strong>. Centang kotak ini jika Anda ingin memperbarui penempatan mereka pada tahun ajaran tersebut (riwayat tahun ajaran lain tetap aman).
              </span>
            </label>
          )}

          {/* Validation Table Matching Screenshot */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 font-bold uppercase tracking-wider text-slate-500 text-[11px]">
                  <th className="py-3.5 px-3 w-12 text-center">NO</th>
                  <th className="py-3.5 px-4 min-w-[180px]">NAMA LENGKAP</th>
                  <th className="py-3.5 px-3 min-w-[110px] text-center">NIS</th>
                  <th className="py-3.5 px-3 min-w-[130px] text-center">NISN</th>
                  <th className="py-3.5 px-3 min-w-[90px] text-center">KELAS</th>
                  <th className="py-3.5 px-3 min-w-[100px]">JURUSAN</th>
                  <th className="py-3.5 px-3 min-w-[80px] text-center">ROMBEL</th>
                  <th className="py-3.5 px-4 min-w-[140px]">JENIS KELAMIN</th>
                  <th className="py-3.5 px-4 min-w-[130px]">TEMPAT LAHIR</th>
                  <th className="py-3.5 px-3 min-w-[120px] text-center">TANGGAL LAHIR</th>
                  <th className="py-3.5 px-4 min-w-[100px] text-center">STATUS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedRows.map((r) => {
                  const hasNameError = Boolean(r.fieldErrors?.name);
                  const hasNisError = Boolean(r.fieldErrors?.nis);
                  const hasNisnError = Boolean(r.fieldErrors?.nisn);
                  const hasKelasError = Boolean(r.fieldErrors?.kelas);
                  const hasJurusanError = Boolean(r.fieldErrors?.jurusan);
                  const hasRombelError = Boolean(r.fieldErrors?.rombel);
                  const hasKelaminError = Boolean(r.fieldErrors?.kelamin);
                  const hasTempatError = Boolean(r.fieldErrors?.tempatLahir);
                  const hasTanggalError = Boolean(r.fieldErrors?.tanggalLahir);

                  return (
                    <tr
                      key={r.index}
                      className={`hover:bg-slate-50/80 transition ${
                        !r.isValid ? "bg-rose-50/20" : ""
                      }`}
                    >
                      {/* NO */}
                      <td className="py-3 px-3 font-mono text-slate-400 text-center font-medium">
                        {r.index}
                      </td>

                      {/* NAMA LENGKAP */}
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          value={r.name}
                          title={r.fieldErrors?.name || ""}
                          placeholder={hasNameError ? "INVALID" : ""}
                          onChange={(e) => handleCellChange(r.index, "name", e.target.value)}
                          className={`w-full rounded-md px-2 py-1 text-xs font-medium transition ${
                            hasNameError
                              ? "border border-rose-300 bg-rose-50/80 text-rose-700 font-semibold focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent hover:border-slate-300 text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>

                      {/* NIS */}
                      <td className="py-3 px-3 text-center">
                        <input
                          type="text"
                          value={r.nis || ""}
                          title={r.fieldErrors?.nis || ""}
                          placeholder={hasNisError ? "INVALID" : ""}
                          onChange={(e) =>
                            handleCellChange(r.index, "nis", e.target.value)
                          }
                          className={`w-28 text-center rounded-md px-2 py-1 text-xs font-mono transition ${
                            hasNisError
                              ? "border border-rose-300 bg-rose-50/80 text-rose-700 font-semibold focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent hover:border-slate-300 text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>

                      {/* NISN */}
                      <td className="py-3 px-3 text-center">
                        <input
                          type="text"
                          value={r.nisn || ""}
                          title={r.fieldErrors?.nisn || ""}
                          placeholder={hasNisnError ? "INVALID" : ""}
                          onChange={(e) =>
                            handleCellChange(r.index, "nisn", e.target.value)
                          }
                          className={`w-28 text-center rounded-md px-2 py-1 text-xs font-mono transition ${
                            hasNisnError
                              ? "border border-rose-300 bg-rose-50/80 text-rose-700 font-semibold focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent hover:border-slate-300 text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>

                      {/* KELAS (X, XI, XII) */}
                      <td className="py-3 px-3 text-center">
                        <input
                          type="text"
                          value={r.kelas}
                          placeholder={hasKelasError ? "INVALID" : ""}
                          onChange={(e) => handleCellChange(r.index, "kelas", e.target.value)}
                          className={`w-20 text-center rounded-md px-2 py-1 text-xs uppercase font-medium transition ${
                            hasKelasError
                              ? "border border-rose-300 bg-rose-50/80 text-rose-700 font-semibold focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent hover:border-slate-300 text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>

                      {/* JURUSAN */}
                      <td className="py-3 px-3">
                        <input
                          type="text"
                          value={r.jurusan}
                          title={r.fieldErrors?.jurusan || ""}
                          placeholder={hasJurusanError ? "INVALID" : ""}
                          onChange={(e) =>
                            handleCellChange(r.index, "jurusan", e.target.value.toUpperCase())
                          }
                          className={`w-20 rounded-md px-2 py-1 text-xs uppercase font-medium transition ${
                            hasJurusanError
                              ? "border border-rose-300 bg-rose-50/80 text-rose-700 font-semibold focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent hover:border-slate-300 text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>

                      {/* ROMBEL */}
                      <td className="py-3 px-3 text-center">
                        <input
                          type="text"
                          maxLength={3}
                          value={r.rombel}
                          placeholder={hasRombelError ? "INVALID" : ""}
                          onChange={(e) =>
                            handleCellChange(r.index, "rombel", e.target.value.replace(/\D/g, ""))
                          }
                          className={`w-14 text-center rounded-md px-2 py-1 text-xs font-medium transition ${
                            hasRombelError
                              ? "border border-rose-300 bg-rose-50/80 text-rose-700 font-semibold focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent hover:border-slate-300 text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>

                      {/* JENIS KELAMIN with dropdown indicator matching screenshot */}
                      <td className="py-3 px-4">
                        <div className="relative inline-block w-full">
                          <select
                            value={r.kelamin || ""}
                            onChange={(e) => handleCellChange(r.index, "kelamin", e.target.value)}
                            className={`w-full appearance-none rounded-md px-2.5 py-1 text-xs transition cursor-pointer pr-6 font-medium ${
                              hasKelaminError || !r.kelamin
                                ? "border border-rose-300 bg-rose-50/80 text-rose-700 font-semibold focus:outline-rose-500"
                                : "border border-transparent bg-transparent hover:border-slate-300 text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                            }`}
                          >
                            {(!r.kelamin ||
                              (r.kelamin !== "Laki-laki" && r.kelamin !== "Perempuan")) && (
                              <option value="" disabled className="text-rose-600 font-semibold">
                                INVALID
                              </option>
                            )}
                            <option value="Laki-laki">Laki-laki</option>
                            <option value="Perempuan">Perempuan</option>
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                        </div>
                      </td>

                      {/* TEMPAT LAHIR */}
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          value={r.tempatLahir}
                          placeholder={hasTempatError ? "INVALID" : ""}
                          onChange={(e) => handleCellChange(r.index, "tempatLahir", e.target.value)}
                          className={`w-28 rounded-md px-2 py-1 text-xs transition ${
                            hasTempatError
                              ? "border border-rose-300 bg-rose-50/80 text-rose-700 font-semibold focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent hover:border-slate-300 text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>

                      {/* TANGGAL LAHIR */}
                      <td className="py-3 px-3 text-center">
                        <input
                          type="text"
                          value={r.tanggalLahir}
                          placeholder="DD/MM/YYYY"
                          onChange={(e) =>
                            handleCellChange(r.index, "tanggalLahir", e.target.value)
                          }
                          className={`w-28 text-center rounded-md px-2 py-1 text-xs font-mono transition ${
                            hasTanggalError
                              ? "border border-rose-300 bg-rose-50/80 text-rose-700 font-semibold focus:outline-rose-500 placeholder-rose-400"
                              : "border border-transparent bg-transparent hover:border-slate-300 text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-hidden"
                          }`}
                        />
                      </td>

                      {/* STATUS (Pill Badge matching screenshot) */}
                      <td className="py-3 px-4 text-center">
                        {r.status === "VALID" ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 whitespace-nowrap">
                            <span className="size-1.5 rounded-full bg-emerald-500" />
                            VALID
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 whitespace-nowrap cursor-help"
                            title={r.errors.join(" • ")}
                          >
                            <span className="size-1.5 rounded-full bg-rose-500" />
                            ERROR
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-between border-t border-slate-200 pt-4">
            <Button variant="outline" onClick={() => setStep(1)}>
              Kembali ke Unggah
            </Button>
            <div className="flex items-center gap-3">
              {errorCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setServerErrorMsg(null);
                    setShowErrorAlertModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 underline"
                >
                  <AlertCircle className="size-4" />
                  Lihat {errorCount} Peringatan Data Invalid
                </button>
              )}
              <Button
                onClick={handleCommitImport}
                disabled={loading || rows.length === 0}
                className={`font-semibold shadow-xs transition ${
                  errorCount > 0
                    ? "bg-rose-600 hover:bg-rose-700 text-white"
                    : "bg-blue-600 hover:bg-blue-700 text-white"
                }`}
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <Spinner size="sm" /> Menyimpan ke Sistem...
                  </span>
                ) : errorCount > 0 ? (
                  `Periksa & Perbaiki (${errorCount} Error)`
                ) : (
                  `Konfirmasi & Tambah (${validCount} Siswa Valid)`
                )}
              </Button>
            </div>
          </div>

          {/* Centered Modal Peringatan Card Invalid */}
          {showErrorAlertModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
              <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="flex size-10 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                      <AlertCircle className="size-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Peringatan Data Siswa Invalid
                      </h3>
                      <p className="text-xs text-slate-500">
                        Impor tidak dapat dilanjutkan sebelum seluruh data valid
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setShowErrorAlertModal(false);
                      setServerErrorMsg(null);
                    }}
                    className="text-slate-400 hover:text-slate-600 transition"
                  >
                    <X className="size-5" />
                  </button>
                </div>

                <div className="mt-4">
                  <p className="text-xs text-slate-600 mb-3">
                    {serverErrorMsg
                      ? "Pesan kesalahan dari sistem:"
                      : `Sistem mendeteksi ${errorCount} baris data yang belum lengkap atau formatnya tidak sesuai ketentuan:`}
                  </p>

                  <div className="max-h-64 overflow-y-auto space-y-2 rounded-xl border border-rose-100 bg-rose-50/40 p-3">
                    {serverErrorMsg && (
                      <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-rose-700 shadow-xs border border-rose-200">
                        <span className="size-2 shrink-0 rounded-full bg-rose-500" />
                        <span className="break-words">{serverErrorMsg}</span>
                      </div>
                    )}
                    {rows
                      .filter((r) => !r.isValid)
                      .flatMap((r) => {
                        const msgs: string[] = [];
                        const dupErrors = r.errors.filter((e) => e.startsWith("Siswa: "));
                        msgs.push(...dupErrors);

                        const studentName = r.name?.trim() || `Baris ${r.index}`;
                        Object.keys(r.fieldErrors || {}).forEach((f) => {
                          if (f === "nis" && dupErrors.some((e) => e.includes("memiliki nis yang sama"))) return;
                          if (f === "nisn" && dupErrors.some((e) => e.includes("memiliki nisn yang sama"))) return;
                          msgs.push(`Data "${studentName}" bagian "${FIELD_NAMES_ID[f] || f}" invalid!`);
                        });

                        if (msgs.length === 0) {
                          msgs.push(`Data "${studentName}" bagian "data" invalid!`);
                        }
                        return msgs;
                      })
                      .map((msg, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-rose-700 shadow-xs border border-rose-200"
                        >
                          <span className="size-2 shrink-0 rounded-full bg-rose-500" />
                          <span className="break-words">{msg}</span>
                        </div>
                      ))}
                  </div>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                  <span className="text-[11px] text-slate-400">
                    Klik pada sel merah di tabel untuk mengedit data langsung
                  </span>
                  <Button
                    onClick={() => {
                      setShowErrorAlertModal(false);
                      setServerErrorMsg(null);
                      setFilterOnlyErrors(true);
                    }}
                    className="bg-blue-600 text-white hover:bg-blue-700 font-semibold text-xs"
                  >
                    Tutup & Perbaiki Data
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 3: Success Screen */}
      {step === 3 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-xs">
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="size-8" />
          </div>
          <h2 className="mt-4 text-2xl font-bold text-slate-900">Impor Data Siswa Berhasil!</h2>
          <p className="mt-2 text-sm text-slate-500 max-w-md mx-auto">
            Semua data siswa yang valid telah berhasil ditambahkan ke dalam database sekolah, dan akun login siswa telah otomatis aktif.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/admin/students"
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 shadow-xs transition"
            >
              Lihat Daftar Siswa
            </Link>
            <Button variant="outline" onClick={() => setStep(1)}>
              Impor Berkas Lain
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
