import * as XLSX from "xlsx";
import { formatTeacherWithKode, KODE_GURU_REGEX } from "@/lib/kode-guru";
import {
  parseApplicableGrades,
  type ApplicableGrade,
  type SubjectCategory,
} from "@/lib/subject-classification";

export const MAX_SUBJECTS_PER_TEACHER = 2;

export const SUBJECT_IMPORT_HEADERS = [
  "Kode",
  "Nama Mata Pelajaran",
  "Kategori / Kode Jurusan",
  "Jenjang",
  "Guru Pengampu",
] as const;

export const SUBJECT_REF_JURUSAN_HEADER = "Kode Jurusan" as const;

export type SubjectImportRawRow = {
  rowNumber?: number;
  kode?: string;
  nama?: string;
  kategoriJurusan?: string;
  jenjang?: string;
  guruPengampu?: string;
};

export type SubjectImportRefJurusanRow = {
  rowNumber: number;
  kodeJurusan: string;
};

export type ExistingSubjectRef = {
  id: string;
  code: string;
  name: string;
};

export type ExistingDepartmentRef = {
  id: string;
  code: string;
  name: string;
};

export type ExistingTeacherByKodeRef = {
  id: string;
  name: string;
  degree?: string | null;
  kodeGuru: string;
  activeSubjectIds: string[];
};

export type ResolvedTeacherSummary = {
  id: string;
  kodeGuru: string;
  name: string;
  label: string;
};

export type ValidatedSubjectImportRow = {
  rowNumber: number;
  kode: string;
  nama: string;
  kategoriJurusan: string;
  jenjang: string;
  guruPengampu: string;
  category: SubjectCategory | null;
  departmentId: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  applicableGrades: ApplicableGrade[];
  resolvedTeachers: ResolvedTeacherSummary[];
  isValid: boolean;
  status: "VALID" | "ERROR";
  errors: string[];
  fieldErrors: Partial<
    Record<
      "kode" | "nama" | "kategoriJurusan" | "jenjang" | "guruPengampu",
      string
    >
  >;
};

export type ValidatedRefJurusanRow = {
  rowNumber: number;
  kodeJurusan: string;
  isValid: boolean;
  error?: string;
};

export type SubjectImportValidationSummary = {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  totalAssociations: number;
  refJurusanTotal: number;
  refJurusanInvalid: number;
  canCommit: boolean;
  rows: ValidatedSubjectImportRow[];
  refJurusanRows: ValidatedRefJurusanRow[];
};

function setTextColumns(
  ws: XLSX.WorkSheet,
  rowCount: number,
  colIndices: number[]
) {
  for (let r = 1; r <= rowCount; r++) {
    for (const c of colIndices) {
      const ref = XLSX.utils.encode_cell({ r, c });
      const cell = ws[ref];
      if (cell) {
        cell.t = "s";
        cell.z = "@";
      }
    }
  }
}

/**
 * Builds the official downloadable Excel template for Import Mata Pelajaran.
 * Includes the main 5-column table (A-E), an empty spacer column (F), and
 * the optional 1-column "Kode Jurusan" reference table (G).
 */
export function buildSubjectImportTemplateWorkbook(params: {
  departments: Array<{ code: string }>;
}): Buffer {
  const deptCodes = params.departments
    .map((d) => String(d.code || "").trim().toUpperCase())
    .filter(Boolean);

  const sampleDept = deptCodes.includes("PPLG")
    ? "PPLG"
    : deptCodes[0] || "PPLG";
  const refList =
    deptCodes.length > 0
      ? deptCodes
      : ["PPLG", "MPLB", "TJKT", "AKL", "DKV"];

  const mainRows: string[][] = [
    [...SUBJECT_IMPORT_HEADERS],
    ["MTK", "Matematika", "Umum", "10,11,12", "88,91"],
    ["BING", "Bahasa Inggris", "Umum", "10,11,12", "04,67"],
    ["JPN", "Bahasa Jepang", sampleDept, "11,12", "22"],
    ["KIK", "KIK", sampleDept, "12", "88,04"],
  ];

  const totalRows = Math.max(mainRows.length, refList.length + 1);
  const combinedAoa: string[][] = [];

  for (let r = 0; r < totalRows; r++) {
    const main = mainRows[r] || ["", "", "", "", ""];
    const refCell =
      r === 0 ? SUBJECT_REF_JURUSAN_HEADER : refList[r - 1] || "";
    combinedAoa.push([
      main[0],
      main[1],
      main[2],
      main[3],
      main[4],
      "",
      refCell,
    ]);
  }

  const wsMain = XLSX.utils.aoa_to_sheet(combinedAoa);
  // Format Kode (0), Kategori / Kode Jurusan (2), Jenjang (3), Guru Pengampu (4), Kode Jurusan ref (6) as Text
  setTextColumns(wsMain, totalRows - 1, [0, 2, 3, 4, 6]);
  wsMain["!cols"] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 26 },
    { wch: 16 },
    { wch: 24 },
    { wch: 4 },
    { wch: 18 },
  ];

  const instructionRows = [
    ["PANDUAN IMPOR MATA PELAJARAN — LEARNIX LMS"],
    [""],
    ["Kolom", "Wajib?", "Aturan & Format"],
    [
      "Kode",
      "Wajib",
      "Kode unik mata pelajaran (huruf kapital, contoh: MTK, BING, JPN, KIK). Tidak boleh duplikat di file atau sudah terdaftar.",
    ],
    [
      "Nama Mata Pelajaran",
      "Wajib",
      "Nama lengkap mata pelajaran yang akan ditampilkan di sistem.",
    ],
    [
      "Kategori / Kode Jurusan",
      "Wajib",
      "Isi 'Umum' (berlaku otomatis untuk seluruh jurusan) atau isi Kode Jurusan yang terdaftar di Learnix (contoh: PPLG, MPLB, TJKT, AKL, DKV) untuk kategori Khusus Jurusan. JANGAN isi nama panjang jurusan.",
    ],
    [
      "Jenjang",
      "Wajib",
      "Tingkat kelas yang berlaku: 10, 11, dan/atau 12 dipisahkan tanda koma (contoh: 10,11,12 atau 11,12 atau 12). Format kolom sebagai Teks.",
    ],
    [
      "Guru Pengampu",
      "Wajib",
      "Satu atau lebih Kode Guru 2 digit dipisahkan tanda koma (contoh: 88 atau 88,91,04). Format kolom sebagai Teks agar angka 0 di depan (misal 04) tetap terjaga. Setiap guru maksimal mengampu 2 mapel.",
    ],
    [
      "Kode Jurusan (Kolom G)",
      "Opsional",
      "Tabel referensi opsional berisi daftar Kode Jurusan (1 kolom saja, tanpa 'Umum' maupun nama jurusan). Tetap divalidasi terhadap database jurusan.",
    ],
  ];

  const wsInstructions = XLSX.utils.aoa_to_sheet(instructionRows);
  wsInstructions["!cols"] = [{ wch: 28 }, { wch: 12 }, { wch: 90 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, "Template Mapel");
  XLSX.utils.book_append_sheet(wb, wsInstructions, "Petunjuk Pengisian");

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/**
 * Pure validator for Import Mata Pelajaran (used by both preview and commit).
 */
export function validateSubjectImportData(params: {
  rows: SubjectImportRawRow[];
  refJurusanRows?: SubjectImportRefJurusanRow[];
  context: {
    existingSubjectsByCode: Map<string, ExistingSubjectRef>;
    departmentsByCode: Map<string, ExistingDepartmentRef>;
    teachersByKodeGuru: Map<string, ExistingTeacherByKodeRef>;
    duplicateKodeGuruInDb?: Set<string>;
  };
}): SubjectImportValidationSummary {
  const { rows, refJurusanRows = [], context } = params;

  // Count occurrences of each subject code within the file
  const fileCodeCounts = new Map<string, number>();
  for (const raw of rows) {
    const code = String(raw.kode || "").trim().toUpperCase();
    if (code) {
      fileCodeCounts.set(code, (fileCodeCounts.get(code) || 0) + 1);
    }
  }

  // Track how many new subjects each teacher is assigned in this file
  const newSubjectCountByTeacherId = new Map<string, number>();

  const validatedRows: ValidatedSubjectImportRow[] = rows.map((raw, idx) => {
    const rowNumber = raw.rowNumber ?? idx + 1;
    const kode = String(raw.kode || "").trim().toUpperCase();
    const nama = String(raw.nama || "").trim().replace(/\s+/g, " ");
    const kategoriJurusan = String(raw.kategoriJurusan || "").trim();
    const jenjang = String(raw.jenjang || "").trim();
    const guruPengampu = String(raw.guruPengampu || "").trim();

    const errors: string[] = [];
    const fieldErrors: ValidatedSubjectImportRow["fieldErrors"] = {};

    // 1. Validate Kode
    if (!kode) {
      errors.push("Kode Mata Pelajaran wajib diisi.");
      fieldErrors.kode = "Wajib diisi";
    } else if (/\s/.test(kode)) {
      errors.push(`Kode Mata Pelajaran "${kode}" tidak boleh mengandung spasi.`);
      fieldErrors.kode = "Tidak boleh ada spasi";
    } else {
      if ((fileCodeCounts.get(kode) || 0) > 1) {
        errors.push(`Kode Mata Pelajaran "${kode}" duplikat di dalam file.`);
        fieldErrors.kode = "Duplikat di file";
      }
      const existingSub = context.existingSubjectsByCode.get(kode);
      if (existingSub) {
        errors.push(`Kode Mata Pelajaran ${kode} sudah terdaftar.`);
        fieldErrors.kode = "Sudah terdaftar";
      }
    }

    // 2. Validate Nama Mata Pelajaran
    if (!nama) {
      errors.push("Nama Mata Pelajaran wajib diisi.");
      fieldErrors.nama = "Wajib diisi";
    }

    // 3. Validate Kategori / Kode Jurusan
    let category: SubjectCategory | null = null;
    let departmentId: string | null = null;
    let departmentCode: string | null = null;
    let departmentName: string | null = null;

    if (!kategoriJurusan) {
      errors.push("Kategori / Kode Jurusan wajib diisi.");
      fieldErrors.kategoriJurusan = "Wajib diisi";
    } else if (kategoriJurusan.toLowerCase() === "umum") {
      category = "Umum";
      departmentCode = "Umum";
    } else {
      const dept = context.departmentsByCode.get(kategoriJurusan.toUpperCase());
      if (!dept) {
        errors.push(`Kode Jurusan ${kategoriJurusan} tidak ditemukan.`);
        fieldErrors.kategoriJurusan = "Kode Jurusan tidak ditemukan";
      } else {
        category = "Khusus Jurusan";
        departmentId = dept.id;
        departmentCode = dept.code;
        departmentName = dept.name;
      }
    }

    // 4. Validate Jenjang (10, 11, and/or 12)
    const gradeCheck = parseApplicableGrades(jenjang);
    const applicableGrades = gradeCheck.grades;
    if (gradeCheck.error) {
      errors.push(gradeCheck.error);
      fieldErrors.jenjang = gradeCheck.fieldError || "Jenjang tidak valid";
    }

    // 5. Validate Guru Pengampu (comma-separated 2-digit Kode Guru)
    const resolvedTeachers: ResolvedTeacherSummary[] = [];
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
        const seenInRow = new Set<string>();
        for (const token of tokens) {
          if (!KODE_GURU_REGEX.test(token)) {
            errors.push(
              `Kode Guru harus terdiri dari tepat 2 digit ("${token}").`
            );
            fieldErrors.guruPengampu =
              fieldErrors.guruPengampu || "Format Kode Guru tidak valid";
            continue;
          }

          if (seenInRow.has(token)) {
            errors.push(
              `Kode Guru ${token} duplikat pada baris mata pelajaran yang sama.`
            );
            fieldErrors.guruPengampu =
              fieldErrors.guruPengampu || "Kode Guru duplikat";
            continue;
          }
          seenInRow.add(token);

          if (context.duplicateKodeGuruInDb?.has(token)) {
            errors.push(
              `Kode Guru ${token} dimiliki oleh lebih dari satu akun guru.`
            );
            fieldErrors.guruPengampu =
              fieldErrors.guruPengampu || "Kode Guru konflik di DB";
            continue;
          }

          const teacher = context.teachersByKodeGuru.get(token);
          if (!teacher) {
            errors.push(`Kode Guru ${token} tidak ditemukan.`);
            fieldErrors.guruPengampu =
              fieldErrors.guruPengampu || "Kode Guru tidak ditemukan";
            continue;
          }

          const currentFileCount =
            newSubjectCountByTeacherId.get(teacher.id) || 0;
          const projectedTotal =
            teacher.activeSubjectIds.length + currentFileCount + 1;
          if (projectedTotal > MAX_SUBJECTS_PER_TEACHER) {
            errors.push(
              `Guru ${formatTeacherWithKode(teacher)} melebihi batas maksimal ${MAX_SUBJECTS_PER_TEACHER} mata pelajaran.`
            );
            fieldErrors.guruPengampu =
              fieldErrors.guruPengampu || "Melebihi kuota 2 mapel";
            continue;
          }

          resolvedTeachers.push({
            id: teacher.id,
            kodeGuru: teacher.kodeGuru,
            name: teacher.name,
            label: formatTeacherWithKode(teacher),
          });
        }

        // Only increment teacher subject count if the row's teacher list had no errors
        if (!fieldErrors.guruPengampu) {
          for (const rt of resolvedTeachers) {
            newSubjectCountByTeacherId.set(
              rt.id,
              (newSubjectCountByTeacherId.get(rt.id) || 0) + 1
            );
          }
        }
      }
    }

    const isValid = errors.length === 0;
    return {
      rowNumber,
      kode,
      nama,
      kategoriJurusan,
      jenjang,
      guruPengampu,
      category,
      departmentId,
      departmentCode,
      departmentName,
      applicableGrades,
      resolvedTeachers,
      isValid,
      status: isValid ? "VALID" : "ERROR",
      errors,
      fieldErrors,
    };
  });

  // 5. Validate optional Kode Jurusan reference table
  const refSeen = new Map<string, number>();
  for (const refRow of refJurusanRows) {
    const code = String(refRow.kodeJurusan || "").trim().toUpperCase();
    if (code) {
      refSeen.set(code, (refSeen.get(code) || 0) + 1);
    }
  }

  const validatedRefRows: ValidatedRefJurusanRow[] = refJurusanRows
    .filter((r) => String(r.kodeJurusan || "").trim().length > 0)
    .map((r) => {
      const code = String(r.kodeJurusan || "").trim().toUpperCase();
      let error: string | undefined;

      if (!context.departmentsByCode.has(code)) {
        error = `Kode Jurusan ${code} pada tabel referensi tidak ditemukan.`;
      } else if ((refSeen.get(code) || 0) > 1) {
        error = `Kode Jurusan ${code} duplikat pada tabel referensi.`;
      }

      return {
        rowNumber: r.rowNumber,
        kodeJurusan: code,
        isValid: !error,
        error,
      };
    });

  const validRows = validatedRows.filter((r) => r.isValid).length;
  const invalidRows = validatedRows.length - validRows;
  const refJurusanInvalid = validatedRefRows.filter((r) => !r.isValid).length;
  const totalAssociations = validatedRows
    .filter((r) => r.isValid)
    .reduce((sum, r) => sum + r.resolvedTeachers.length, 0);

  return {
    totalRows: validatedRows.length,
    validRows,
    invalidRows,
    totalAssociations,
    refJurusanTotal: validatedRefRows.length,
    refJurusanInvalid,
    canCommit:
      validatedRows.length > 0 && invalidRows === 0 && refJurusanInvalid === 0,
    rows: validatedRows,
    refJurusanRows: validatedRefRows,
  };
}
