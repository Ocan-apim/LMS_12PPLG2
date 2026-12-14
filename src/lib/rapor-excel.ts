import crypto from "crypto";
import * as XLSX from "xlsx";
import type {
  RaporActivityCategory,
  RaporWeightsConfig,
} from "./rapor-pure";

function computeFinalGradeIfComplete(params: {
  activities: Array<{ category: RaporActivityCategory; score: number | null }>;
  weights: RaporWeightsConfig;
}): number | null {
  const byCat = {
    tugas: [] as Array<number | null>,
    kuis: [] as Array<number | null>,
    ujian: [] as Array<number | null>,
  };
  for (const a of params.activities) {
    byCat[a.category].push(a.score);
  }
  const avgOf = (arr: Array<number | null>): number | null => {
    if (arr.length === 0) return null;
    for (const v of arr) {
      if (typeof v !== "number" || !Number.isFinite(v)) return null;
    }
    return arr.reduce<number>((s, v) => s + (v as number), 0) / arr.length;
  };
  const tAvg = avgOf(byCat.tugas);
  const kAvg = avgOf(byCat.kuis);
  const uAvg = avgOf(byCat.ujian);
  if (params.weights.tugasWeight > 0 && tAvg === null) return null;
  if (params.weights.kuisWeight > 0 && kAvg === null) return null;
  if (params.weights.ujianWeight > 0 && uAvg === null) return null;
  const raw =
    ((tAvg ?? 0) * params.weights.tugasWeight +
      (kAvg ?? 0) * params.weights.kuisWeight +
      (uAvg ?? 0) * params.weights.ujianWeight) /
    100;
  return Math.round((Math.max(0, Math.min(100, raw)) + Number.EPSILON) * 100) / 100;
}

export const RAPOR_META_SHEET_NAME = "_learnix_meta";
export const RAPOR_DATA_SHEET_NAME = "Nilai Rapor";
export const RAPOR_SCHEMA_VERSION = "1.0";

export interface RaporExportActivityMeta {
  colIndex: number; // 0-based column index in the visible sheet (starts at 2)
  activityId: string;
  sourceType: "assignment" | "quiz";
  category: RaporActivityCategory;
  title: string;
  createdAt: string;
}

export interface RaporExportStudentMeta {
  rowIndex: number; // 0-based row index in the visible sheet (starts at 1, after header row 0)
  studentId: string;
  nis: string;
  nisn: string;
  name: string;
}

export interface RaporExportMetadata {
  schemaVersion: string;
  courseClassId: string;
  rombelId: string;
  subjectId: string;
  teacherId: string;
  academicYear: string;
  semester: "Ganjil" | "Genap";
  exportedAt: string;
  activities: RaporExportActivityMeta[];
  students: RaporExportStudentMeta[];
}

export interface RaporExportPayload {
  metadata: Omit<RaporExportMetadata, "exportedAt" | "schemaVersion">;
  studentScores: Map<string, Map<string, number | null>>;
  weights: RaporWeightsConfig;
}

function computeMetaSignature(meta: RaporExportMetadata): string {
  const secret = process.env.JWT_SECRET || "learnix-rapor-meta-v1";
  const canonical = JSON.stringify({
    schemaVersion: meta.schemaVersion,
    courseClassId: meta.courseClassId,
    rombelId: meta.rombelId,
    subjectId: meta.subjectId,
    teacherId: meta.teacherId,
    academicYear: meta.academicYear,
    semester: meta.semester,
    exportedAt: meta.exportedAt,
    activities: meta.activities,
    students: meta.students,
  });
  return crypto.createHmac("sha256", secret).update(canonical).digest("hex");
}

export function buildRaporExcelWorkbook(payload: RaporExportPayload): {
  workbook: XLSX.WorkBook;
  buffer: Buffer;
  metadata: RaporExportMetadata;
} {
  const fullMeta: RaporExportMetadata = {
    schemaVersion: RAPOR_SCHEMA_VERSION,
    ...payload.metadata,
    exportedAt: new Date().toISOString(),
  };

  // Visible sheet headers: No., Nama, ...Tugas (oldest->newest), ...Kuis/Ujian (oldest->newest), Nilai Akhir
  const headers: string[] = [
    "No.",
    "Nama",
    ...fullMeta.activities.map((a) => a.title),
    "Nilai Akhir",
  ];

  const rows: Array<Array<string | number>> = [];

  for (let i = 0; i < fullMeta.students.length; i++) {
    const st = fullMeta.students[i];
    const stScores = payload.studentScores.get(st.studentId);

    const activityValues: Array<string | number> = [];
    const gradeInputs: Array<{
      category: RaporActivityCategory;
      score: number | null;
    }> = [];

    for (const act of fullMeta.activities) {
      const score = stScores?.get(act.activityId) ?? null;
      if (typeof score === "number" && Number.isFinite(score)) {
        activityValues.push(score);
        gradeInputs.push({ category: act.category, score });
      } else {
        activityValues.push("");
        gradeInputs.push({ category: act.category, score: null });
      }
    }

    const finalGrade = computeFinalGradeIfComplete({
      activities: gradeInputs,
      weights: payload.weights,
    });

    rows.push([
      i + 1,
      st.name,
      ...activityValues,
      finalGrade !== null ? finalGrade : "",
    ]);
  }

  const aoa = [headers, ...rows];
  const dataSheet = XLSX.utils.aoa_to_sheet(aoa);

  dataSheet["!cols"] = headers.map((h, colIdx) => {
    let maxLen = h.length;
    for (const r of rows) {
      const len = String(r[colIdx] ?? "").length;
      if (len > maxLen) maxLen = len;
    }
    if (colIdx === 0) return { wch: 6 };
    if (colIdx === 1) return { wch: Math.min(Math.max(maxLen + 3, 22), 40) };
    return { wch: Math.min(Math.max(maxLen + 3, 14), 38) };
  });

  // Hidden metadata sheet
  const signature = computeMetaSignature(fullMeta);
  const metaJson = JSON.stringify(fullMeta);
  // Split JSON into 30k-char chunks if needed (Excel cell limit is 32767 chars)
  const chunks: string[] = [];
  for (let i = 0; i < metaJson.length; i += 30000) {
    chunks.push(metaJson.slice(i, i + 30000));
  }

  const metaAoa: Array<Array<string | number>> = [
    ["key", "value"],
    ["schemaVersion", fullMeta.schemaVersion],
    ["signature", signature],
    ["chunkCount", chunks.length],
    ...chunks.map((chunk, idx) => [`chunk_${idx}`, chunk]),
  ];
  const metaSheet = XLSX.utils.aoa_to_sheet(metaAoa);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, dataSheet, RAPOR_DATA_SHEET_NAME);
  XLSX.utils.book_append_sheet(wb, metaSheet, RAPOR_META_SHEET_NAME);
  wb.Workbook = {
    Sheets: [
      { name: RAPOR_DATA_SHEET_NAME, Hidden: 0 },
      { name: RAPOR_META_SHEET_NAME, Hidden: 2 },
    ],
  };

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return { workbook: wb, buffer, metadata: fullMeta };
}

export interface ParsedRaporWorkbookResult {
  valid: boolean;
  errors: string[];
  metadata?: RaporExportMetadata;
  headers?: string[];
  parsedRows?: Array<{
    rowNumber: number; // 1-based Excel row number
    studentId: string;
    studentName: string;
    activityScores: Array<{
      colIndex: number;
      activityId: string;
      sourceType: "assignment" | "quiz";
      category: RaporActivityCategory;
      title: string;
      score: number | null;
      rawValue: unknown;
      cellError?: string;
    }>;
  }>;
}

export function parseRaporExcelWorkbook(buffer: Buffer): ParsedRaporWorkbookResult {
  const errors: string[] = [];
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buffer, { type: "buffer" });
  } catch {
    return {
      valid: false,
      errors: ["File bukan format Excel (.xlsx) yang valid atau file rusak."],
    };
  }

  const metaSheet = wb.Sheets[RAPOR_META_SHEET_NAME];
  if (!metaSheet) {
    return {
      valid: false,
      errors: [
        "Metadata internal Learnix (_learnix_meta) tidak ditemukan pada file Excel. Kemungkinan file bukan hasil export Rapor Learnix atau telah disimpan ulang oleh aplikasi yang menghapus sheet tersembunyi.",
      ],
    };
  }

  const metaRows = XLSX.utils.sheet_to_json<Array<unknown>>(metaSheet, {
    header: 1,
    defval: "",
  });
  const metaKv = new Map<string, string>();
  for (let i = 1; i < metaRows.length; i++) {
    const k = String(metaRows[i]?.[0] ?? "").trim();
    const v = String(metaRows[i]?.[1] ?? "");
    if (k) metaKv.set(k, v);
  }

  const schemaVersion = metaKv.get("schemaVersion");
  const signature = metaKv.get("signature");
  const chunkCount = Number(metaKv.get("chunkCount") || 0);

  if (schemaVersion !== RAPOR_SCHEMA_VERSION || !signature || chunkCount < 1) {
    return {
      valid: false,
      errors: [
        "Metadata internal Learnix tidak lengkap atau versi skema tidak didukung. Silakan export ulang dari menu Guru.",
      ],
    };
  }

  let jsonStr = "";
  for (let i = 0; i < chunkCount; i++) {
    const chunk = metaKv.get(`chunk_${i}`);
    if (chunk === undefined) {
      return {
        valid: false,
        errors: ["Metadata internal terpotong atau rusak. Silakan export ulang."],
      };
    }
    jsonStr += chunk;
  }

  let metadata: RaporExportMetadata;
  try {
    metadata = JSON.parse(jsonStr) as RaporExportMetadata;
  } catch {
    return {
      valid: false,
      errors: ["Metadata internal tidak dapat dibaca (JSON tidak valid)."],
    };
  }

  const expectedSig = computeMetaSignature(metadata);
  if (signature !== expectedSig) {
    return {
      valid: false,
      errors: [
        "Verifikasi integritas metadata gagal. Metadata internal mungkin telah diubah secara manual.",
      ],
    };
  }

  const dataSheetName =
    wb.SheetNames.find((n) => n === RAPOR_DATA_SHEET_NAME) ||
    wb.SheetNames.find((n) => n !== RAPOR_META_SHEET_NAME);

  if (!dataSheetName || !wb.Sheets[dataSheetName]) {
    return {
      valid: false,
      errors: ["Worksheet nilai utama tidak ditemukan pada file Excel."],
    };
  }

  const dataRows = XLSX.utils.sheet_to_json<Array<unknown>>(
    wb.Sheets[dataSheetName],
    {
      header: 1,
      defval: "",
      raw: true,
    }
  );

  if (dataRows.length < 2) {
    return {
      valid: false,
      errors: ["File Excel tidak memiliki baris data siswa."],
    };
  }

  const headers = (dataRows[0] || []).map((h) => String(h ?? "").trim());
  const expectedColCount = 2 + metadata.activities.length + 1;

  if (headers.length < expectedColCount) {
    errors.push(
      `Jumlah kolom pada sheet utama (${headers.length}) tidak sesuai dengan metadata (${expectedColCount}). Pastikan kolom tidak dihapus atau digeser.`
    );
  }

  // Verify header alignment against metadata activities
  for (const act of metadata.activities) {
    const actualHeader = headers[act.colIndex];
    if (actualHeader !== act.title) {
      errors.push(
        `Kolom ke-${act.colIndex + 1} ("${actualHeader ?? ""}") tidak cocok dengan aktivitas "${act.title}" pada metadata. Jangan mengubah urutan atau menghapus kolom aktivitas.`
      );
    }
  }

  // Verify no duplicate internal activityIds
  const seenActIds = new Set<string>();
  for (const act of metadata.activities) {
    if (seenActIds.has(act.activityId)) {
      errors.push(
        `Terdeteksi ID aktivitas duplikat pada metadata: ${act.activityId}.`
      );
    }
    seenActIds.add(act.activityId);
  }

  // Verify student rows against metadata
  const seenStudentIds = new Set<string>();
  const parsedRows: ParsedRaporWorkbookResult["parsedRows"] = [];

  for (const stMeta of metadata.students) {
    if (seenStudentIds.has(stMeta.studentId)) {
      errors.push(
        `Siswa duplikat terdeteksi pada metadata: ${stMeta.name} (${stMeta.studentId}).`
      );
      continue;
    }
    seenStudentIds.add(stMeta.studentId);

    const row = dataRows[stMeta.rowIndex];
    const excelRowNum = stMeta.rowIndex + 1;
    if (!row) {
      errors.push(
        `Baris ${excelRowNum} untuk siswa "${stMeta.name}" tidak ditemukan pada sheet utama.`
      );
      continue;
    }

    const rowName = String(row[1] ?? "").trim();
    if (rowName && rowName !== stMeta.name) {
      errors.push(
        `Baris ${excelRowNum}: Nama siswa ("${rowName}") tidak sesuai dengan metadata ("${stMeta.name}"). Pastikan baris siswa tidak digeser atau diurutkan ulang.`
      );
    }

    const activityScores = metadata.activities.map((act) => {
      const rawVal = row[act.colIndex];
      const strVal = rawVal === null || rawVal === undefined ? "" : String(rawVal).trim();

      if (strVal === "" || strVal === "-") {
        return {
          colIndex: act.colIndex,
          activityId: act.activityId,
          sourceType: act.sourceType,
          category: act.category,
          title: act.title,
          score: null,
          rawValue: rawVal,
        };
      }

      const num = typeof rawVal === "number" ? rawVal : Number(strVal.replace(",", "."));
      if (!Number.isFinite(num) || num < 0 || num > 100) {
        return {
          colIndex: act.colIndex,
          activityId: act.activityId,
          sourceType: act.sourceType,
          category: act.category,
          title: act.title,
          score: null,
          rawValue: rawVal,
          cellError: `Baris ${excelRowNum} (${stMeta.name}), kolom "${act.title}": nilai "${strVal}" tidak valid (harus angka 0–100).`,
        };
      }

      return {
        colIndex: act.colIndex,
        activityId: act.activityId,
        sourceType: act.sourceType,
        category: act.category,
        title: act.title,
        score: Math.round((num + Number.EPSILON) * 100) / 100,
        rawValue: rawVal,
      };
    });

    for (const cell of activityScores) {
      if (cell.cellError) {
        errors.push(cell.cellError);
      }
    }

    parsedRows.push({
      rowNumber: excelRowNum,
      studentId: stMeta.studentId,
      studentName: stMeta.name,
      activityScores,
    });
  }

  // Check if extra non-empty student rows exist beyond metadata
  for (let r = 1; r < dataRows.length; r++) {
    const isKnown = metadata.students.some((s) => s.rowIndex === r);
    if (!isKnown) {
      const extraName = String(dataRows[r]?.[1] ?? "").trim();
      if (extraName) {
        errors.push(
          `Baris ${r + 1}: Siswa "${extraName}" tidak terdaftar pada metadata kelas ini.`
        );
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    metadata,
    headers,
    parsedRows,
  };
}
