import * as XLSX from "xlsx";
import { validateKodeGuru } from "@/lib/kode-guru";

export const ADMIN_STUDENT_EXPORT_HEADERS = [
  "Nama Lengkap",
  "Jenis Kelamin",
  "Tempat Lahir",
  "Tanggal Lahir",
  "Alamat",
  "NISN",
  "NIS",
  "Kelas",
  "Jurusan",
  "Email",
  "Tahun Ajaran",
] as const;

export const ADMIN_TEACHER_EXPORT_HEADERS = [
  "Nama Lengkap",
  "Kode Guru",
  "Gelar",
  "NIP",
  "Email",
  "Username Login",
  "Mata Pelajaran",
  "Rombel Diampu",
  "Wali Kelas",
  "No. Telepon",
  "Tahun Bergabung",
  "Status Aktivasi",
] as const;

export const TEACHER_IMPORT_HEADERS = [
  "Nama Guru",
  "Kode Guru",
  "NIP",
  "Mata Pelajaran",
  "Wali Kelas (Opsional)",
] as const;

export const NIP_REGEX = /^[A-Za-z0-9.\s-]{3,30}$/;
export const WALI_KELAS_FORMAT_REGEX = /^(X|XI|XII)\s+[A-Za-z0-9&-]+(?:\s+[A-Za-z0-9&-]+)*\s+\d+$/i;

export function formatUtcDMY(value?: Date | string | null): string {
  if (!value) return "-";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const year = d.getUTCFullYear();
  return `${day}/${month}/${year}`;
}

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

function computeColWidths(
  headers: readonly string[],
  rows: string[][],
  minWidths: number[],
  maxWidth = 48
) {
  return headers.map((header, idx) => {
    let maxLen = header.length;
    for (const row of rows) {
      const len = String(row[idx] || "").length;
      if (len > maxLen) maxLen = len;
    }
    return {
      wch: Math.min(Math.max(maxLen + 4, minWidths[idx] ?? 12), maxWidth),
    };
  });
}

export function buildAdminStudentsExportWorkbook(
  students: Array<{
    name?: string | null;
    gender?: string | null;
    birthPlace?: string | null;
    birthDate?: Date | string | null;
    address?: string | null;
    alamat?: string | null;
    nisn?: string | null;
    nis?: string | null;
    className?: string | null;
    departmentLabel?: string | null;
    email?: string | null;
    academicYear?: string | null;
  }>
): Buffer {
  const headers = [...ADMIN_STUDENT_EXPORT_HEADERS];
  const rows: string[][] = students.map((st) => [
    st.name?.trim() || "-",
    st.gender?.trim() || "-",
    st.birthPlace?.trim() || "-",
    formatUtcDMY(st.birthDate),
    (st.address || st.alamat || "").trim() || "-",
    st.nisn?.trim() || "-",
    st.nis?.trim() || "-",
    st.className?.trim() || "-",
    st.departmentLabel?.trim() || "-",
    st.email?.trim() || "-",
    st.academicYear?.trim() || "-",
  ]);

  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  // NISN (5), NIS (6)
  setTextColumns(ws, rows.length, [5, 6]);
  ws["!cols"] = computeColWidths(
    headers,
    rows,
    [24, 15, 18, 15, 28, 15, 14, 14, 18, 26, 20]
  );

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Data Siswa");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export function buildAdminTeachersExportWorkbook(
  teachers: Array<{
    name?: string | null;
    kodeGuru?: string | null;
    degree?: string | null;
    nip?: string | null;
    email?: string | null;
    loginUsername?: string | null;
    subjectsSummary?: string | null;
    rombelsSummary?: string | null;
    homeroomClassName?: string | null;
    phone?: string | null;
    joinYearLabel?: string | null;
    activationStatusLabel?: string | null;
  }>
): Buffer {
  const headers = [...ADMIN_TEACHER_EXPORT_HEADERS];
  const rows: string[][] = teachers.map((t) => [
    t.name?.trim() || "-",
    t.kodeGuru?.trim() || "-",
    t.degree?.trim() || "-",
    t.nip?.trim() || "-",
    t.email?.trim() || "-",
    t.loginUsername?.trim() || "-",
    t.subjectsSummary?.trim() || "-",
    t.rombelsSummary?.trim() || "-",
    t.homeroomClassName?.trim() || "-",
    t.phone?.trim() || "-",
    t.joinYearLabel?.trim() || "-",
    t.activationStatusLabel?.trim() || "-",
  ]);

  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  // Kode Guru (1), NIP (3), No. Telepon (9)
  setTextColumns(ws, rows.length, [1, 3, 9]);
  ws["!cols"] = computeColWidths(
    headers,
    rows,
    [26, 12, 12, 22, 28, 18, 30, 34, 16, 16, 16, 18],
    54
  );

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Data Guru");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export function buildTeacherImportTemplateWorkbook(params: {
  subjects: Array<{ name: string; code?: string; category?: string }>;
  rombels: Array<{ name: string; grade?: string; homeroomTeacherName?: string | null }>;
}): Buffer {
  const exampleSub1 =
    params.subjects.find((s) => s.name.toLowerCase() === "basis data")?.name ||
    params.subjects[0]?.name ||
    "Basis Data";
  const exampleSub2 =
    params.subjects.find((s) => s.name.toLowerCase() === "pemrograman web")?.name ||
    params.subjects[1]?.name ||
    exampleSub1;
  const exampleSub3 =
    params.subjects.find((s) => s.name.toLowerCase() === "matematika")?.name ||
    params.subjects[2]?.name ||
    exampleSub1;

  const canonicalRombels = params.rombels.filter((r) =>
    WALI_KELAS_FORMAT_REGEX.test(String(r.name || "").trim())
  );

  const exampleRombel =
    canonicalRombels.find((r) => !r.homeroomTeacherName)?.name ||
    canonicalRombels[0]?.name ||
    "XI PPLG 2";

  const templateData = [
    [...TEACHER_IMPORT_HEADERS],
    ["Budi Santoso", "04", "1987654321", exampleSub1, exampleRombel],
    ["Budi Santoso", "04", "1987654321", exampleSub2, exampleRombel],
    ["Siti Rahma", "88", "1987654322", exampleSub3, ""],
  ];

  const wsTemplate = XLSX.utils.aoa_to_sheet(templateData);
  setTextColumns(wsTemplate, templateData.length - 1, [1, 2]);
  wsTemplate["!cols"] = computeColWidths(
    TEACHER_IMPORT_HEADERS,
    templateData.slice(1),
    [26, 14, 22, 28, 24]
  );

  const instructionRows = [
    ["PANDUAN IMPOR DATA GURU — LEARNIX LMS"],
    [""],
    ["Kolom", "Wajib?", "Aturan & Format"],
    [
      "Nama Guru",
      "Wajib",
      "Nama lengkap guru sesuai SK/identitas resmi. Jika satu guru mengajar beberapa mata pelajaran, gunakan Nama Guru, Kode Guru, dan NIP yang persis sama pada setiap baris.",
    ],
    [
      "Kode Guru",
      "Wajib",
      "Tepat 2 digit angka unik (contoh: 04, 22, 88). Format kolom sebagai Teks agar angka 0 di depan tidak hilang. Tidak boleh sama dengan guru lain.",
    ],
    [
      "NIP",
      "Wajib",
      "Nomor Induk Pegawai (3–30 karakter: huruf, angka, titik, spasi, atau tanda hubung). NIP menjadi identitas unik akun guru. Baris dengan NIP sama akan digabungkan ke 1 akun guru.",
    ],
    [
      "Mata Pelajaran",
      "Wajib",
      "Harus sama persis (exact match, tidak case-sensitive) dengan nama atau kode Mata Pelajaran yang sudah terdaftar pada sheet 'Referensi Mapel & Rombel'. Mapel yang tidak terdaftar akan ditolak.",
    ],
    [
      "Wali Kelas (Opsional)",
      "Opsional",
      "Kosongkan jika guru tidak menjadi Wali Kelas. Jika diisi, gunakan format 'Jenjang Jurusan Rombel' (contoh: X PPLG 1, XI PPLG 2, XII DKV 1, X TJKT 3) sesuai rombel aktif. Satu rombel hanya boleh memiliki 1 Wali Kelas aktif.",
    ],
    [""],
    ["Catatan Penting:"],
    [
      "1. Akun guru baru otomatis dibuatkan username login dan email institusi internal serta berstatus belum diaktivasi (password awal: password123).",
    ],
    [
      "2. Jika NIP sudah terdaftar dengan Nama Guru yang cocok, impor akan memperbarui penugasan mapel/wali kelas secara aman tanpa membuat akun duplikat.",
    ],
    [
      "3. Jika NIP sudah terdaftar dengan Nama Guru yang berbeda, baris akan ditolak untuk mencegah penimpaan akun yang tidak disengaja.",
    ],
  ];

  const wsInstructions = XLSX.utils.aoa_to_sheet(instructionRows);
  wsInstructions["!cols"] = [{ wch: 26 }, { wch: 12 }, { wch: 88 }];

  const maxRefLen = Math.max(params.subjects.length, canonicalRombels.length, 1);
  const refRows: string[][] = [
    ["Mata Pelajaran Terdaftar", "Kode Mapel", "Kategori", "Rombel Aktif", "Status Wali Kelas"],
  ];
  for (let i = 0; i < maxRefLen; i++) {
    const sub = params.subjects[i];
    const rombel = canonicalRombels[i];
    refRows.push([
      sub?.name || "",
      sub?.code || "",
      sub?.category || "",
      rombel?.name || "",
      rombel
        ? rombel.homeroomTeacherName
          ? `Sudah diisi (${rombel.homeroomTeacherName})`
          : "Kosong (Tersedia)"
        : "",
    ]);
  }

  const wsRef = XLSX.utils.aoa_to_sheet(refRows);
  wsRef["!cols"] = [{ wch: 34 }, { wch: 14 }, { wch: 14 }, { wch: 18 }, { wch: 32 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsTemplate, "Template Guru");
  XLSX.utils.book_append_sheet(wb, wsInstructions, "Petunjuk Pengisian");
  XLSX.utils.book_append_sheet(wb, wsRef, "Referensi Mapel & Rombel");

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export function normalizeNip(raw: unknown): string {
  if (raw === undefined || raw === null) return "";
  return String(raw)
    .trim()
    .replace(/\.0+$/, "")
    .replace(/\s+/g, " ");
}

export function normalizeTextKey(raw: unknown): string {
  if (raw === undefined || raw === null) return "";
  return String(raw).trim().replace(/\s+/g, " ").toLowerCase();
}

export type TeacherImportRawRow = {
  rowNumber?: number;
  namaGuru?: string;
  kodeGuru?: string;
  nip?: string;
  mataPelajaran?: string;
  waliKelas?: string;
};

export type ExistingTeacherContext = {
  id: string;
  name: string;
  kodeGuru?: string | null;
  nip: string;
  role: string;
  subjectIds: string[];
  homeroomClassId: string | null;
  homeroomClassName: string | null;
};

export type ExistingSubjectContext = {
  id: string;
  name: string;
  code: string;
};

export type ExistingRombelContext = {
  id: string;
  name: string;
  homeroomTeacherId: string | null;
  homeroomTeacherName: string | null;
};

export type ValidatedTeacherImportRow = {
  rowNumber: number;
  namaGuru: string;
  kodeGuru: string;
  nip: string;
  mataPelajaran: string;
  waliKelas: string;
  matchedSubjectId: string | null;
  matchedSubjectName: string | null;
  matchedRombelId: string | null;
  matchedRombelName: string | null;
  action: "create" | "update" | "error";
  status: "VALID" | "ERROR";
  isValid: boolean;
  errors: string[];
  fieldErrors: Partial<
    Record<
      "namaGuru" | "kodeGuru" | "nip" | "mataPelajaran" | "waliKelas",
      string
    >
  >;
};

export type TeacherImportGroupSummary = {
  nip: string;
  kodeGuru: string;
  namaGuru: string;
  action: "create" | "update" | "error";
  existingTeacherId: string | null;
  rowNumbers: number[];
  newSubjectIds: string[];
  newSubjectNames: string[];
  alreadyAssignedSubjectNames: string[];
  waliKelasId: string | null;
  waliKelasName: string | null;
  waliKelasAction: "assign" | "keep_existing" | "none" | "conflict";
  isValid: boolean;
  errors: string[];
};

export type TeacherImportValidationSummary = {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  totalTeachers: number;
  newTeacherCount: number;
  existingTeacherUpdateCount: number;
  subjectAssignmentCount: number;
  waliKelasAssignmentCount: number;
  canCommit: boolean;
  rows: ValidatedTeacherImportRow[];
  groups: TeacherImportGroupSummary[];
};

/**
 * Pure validator & grouper for Admin Teacher Excel Import.
 * Enforces:
 * - Exact subject matching (no fuzzy matching / auto-creation)
 * - NIP uniqueness and consistency across repeated rows
 * - No silent overwrite of unrelated existing teacher accounts
 * - Strict Wali Kelas format (`Jenjang Jurusan Rombel`) and conflict detection
 * - Duplicate subject detection per teacher
 */
export function validateTeacherImportRows(
  rawRows: TeacherImportRawRow[],
  context: {
    existingUsersByNip: Map<string, ExistingTeacherContext>;
    existingUsersByKodeGuru?: Map<string, ExistingTeacherContext>;
    subjects: ExistingSubjectContext[];
    rombels: ExistingRombelContext[];
  }
): TeacherImportValidationSummary {
  const subjectByNameOrCode = new Map<string, ExistingSubjectContext>();
  for (const s of context.subjects) {
    subjectByNameOrCode.set(normalizeTextKey(s.name), s);
    if (s.code) {
      subjectByNameOrCode.set(normalizeTextKey(s.code), s);
    }
  }

  const rombelByName = new Map<string, ExistingRombelContext>();
  for (const r of context.rombels) {
    rombelByName.set(normalizeTextKey(r.name), r);
  }

  // First pass: validate per-row syntax & master data lookups, and group by NIP
  const groupBuckets = new Map<string, number[]>();
  const rowResults: ValidatedTeacherImportRow[] = rawRows.map((raw, idx) => {
    const rowNumber = raw.rowNumber ?? idx + 1;
    const namaGuru = String(raw.namaGuru || "").trim().replace(/\s+/g, " ");
    const kodeCheck = validateKodeGuru(raw.kodeGuru);
    const kodeGuru = kodeCheck.value;
    const nip = normalizeNip(raw.nip);
    const mataPelajaran = String(raw.mataPelajaran || "").trim().replace(/\s+/g, " ");
    const waliKelas = String(raw.waliKelas || "").trim().replace(/\s+/g, " ");

    const errors: string[] = [];
    const fieldErrors: ValidatedTeacherImportRow["fieldErrors"] = {};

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
        "Format NIP tidak valid (gunakan 3–30 karakter huruf, angka, titik, spasi, atau tanda hubung)."
      );
      fieldErrors.nip = "Format tidak valid";
    }

    let matchedSubject: ExistingSubjectContext | null = null;
    if (!mataPelajaran) {
      errors.push("Mata Pelajaran wajib diisi.");
      fieldErrors.mataPelajaran = "Wajib diisi";
    } else {
      matchedSubject =
        subjectByNameOrCode.get(normalizeTextKey(mataPelajaran)) || null;
      if (!matchedSubject) {
        errors.push(
          `Mata pelajaran "${mataPelajaran}" tidak ditemukan di database Learnix.`
        );
        fieldErrors.mataPelajaran = "Mapel tidak terdaftar";
      }
    }

    let matchedRombel: ExistingRombelContext | null = null;
    if (waliKelas) {
      if (!WALI_KELAS_FORMAT_REGEX.test(waliKelas)) {
        errors.push(
          `Format Wali Kelas "${waliKelas}" tidak valid. Gunakan format "Jenjang Jurusan Rombel" (contoh: XI PPLG 2).`
        );
        fieldErrors.waliKelas = "Format tidak valid";
      } else {
        matchedRombel = rombelByName.get(normalizeTextKey(waliKelas)) || null;
        if (!matchedRombel) {
          errors.push(
            `Rombel "${waliKelas}" tidak ditemukan di database Learnix.`
          );
          fieldErrors.waliKelas = "Rombel tidak ditemukan";
        }
      }
    }

    if (nip) {
      const bucketKey = normalizeTextKey(nip);
      const list = groupBuckets.get(bucketKey) || [];
      list.push(idx);
      groupBuckets.set(bucketKey, list);
    }

    return {
      rowNumber,
      namaGuru,
      kodeGuru,
      nip,
      mataPelajaran,
      waliKelas,
      matchedSubjectId: matchedSubject?.id || null,
      matchedSubjectName: matchedSubject?.name || null,
      matchedRombelId: matchedRombel?.id || null,
      matchedRombelName: matchedRombel?.name || null,
      action: "create",
      status: errors.length === 0 ? "VALID" : "ERROR",
      isValid: errors.length === 0,
      errors,
      fieldErrors,
    };
  });

  // Track which rombels are claimed by which NIP across the file
  const rombelClaims = new Map<string, Set<string>>();
  // Track which Kode Guru values are claimed by which NIP across the file
  const kodeGuruClaims = new Map<string, Set<string>>();
  for (const r of rowResults) {
    if (r.nip && r.matchedRombelId) {
      const nipKey = normalizeTextKey(r.nip);
      const set = rombelClaims.get(r.matchedRombelId) || new Set<string>();
      set.add(nipKey);
      rombelClaims.set(r.matchedRombelId, set);
    }
    if (r.kodeGuru && /^\d{2}$/.test(r.kodeGuru)) {
      const claimId = r.nip ? normalizeTextKey(r.nip) : `__row_${r.rowNumber}`;
      const set = kodeGuruClaims.get(r.kodeGuru) || new Set<string>();
      set.add(claimId);
      kodeGuruClaims.set(r.kodeGuru, set);
    }
  }

  const groups: TeacherImportGroupSummary[] = [];

  for (const [nipKey, indices] of groupBuckets.entries()) {
    const firstRow = rowResults[indices[0]];
    const canonicalNip = firstRow.nip;
    const existingAccount = context.existingUsersByNip.get(nipKey) || null;
    const groupErrors: string[] = [];

    // 1. Check existing account ownership & identity
    let resolvedAction: "create" | "update" | "error" = existingAccount
      ? "update"
      : "create";

    if (existingAccount) {
      if (existingAccount.role !== "guru") {
        const msg = `NIP ${canonicalNip} sudah digunakan oleh akun non-guru (${existingAccount.name} / ${existingAccount.role}).`;
        groupErrors.push(msg);
        resolvedAction = "error";
        for (const i of indices) {
          rowResults[i].errors.push(msg);
          rowResults[i].fieldErrors.nip = "NIP milik peran lain";
        }
      } else {
        // Ensure all rows match existing teacher name safely
        const existingNameKey = normalizeTextKey(existingAccount.name);
        for (const i of indices) {
          if (
            rowResults[i].namaGuru &&
            normalizeTextKey(rowResults[i].namaGuru) !== existingNameKey
          ) {
            const msg = `NIP ${canonicalNip} sudah terdaftar atas nama "${existingAccount.name}", berbeda dengan "${rowResults[i].namaGuru}". Tidak menimpa akun lain.`;
            groupErrors.push(msg);
            resolvedAction = "error";
            rowResults[i].errors.push(msg);
            rowResults[i].fieldErrors.namaGuru = "Tidak cocok dengan NIP";
          }
        }
      }
    } else {
      // New teacher: verify consistent Nama Guru across rows with same NIP
      const distinctNames = new Set(
        indices
          .map((i) => normalizeTextKey(rowResults[i].namaGuru))
          .filter(Boolean)
      );
      if (distinctNames.size > 1) {
        const msg = `Baris dengan NIP ${canonicalNip} memiliki Nama Guru yang berbeda-beda.`;
        groupErrors.push(msg);
        resolvedAction = "error";
        for (const i of indices) {
          rowResults[i].errors.push(msg);
          rowResults[i].fieldErrors.namaGuru = "Nama tidak konsisten";
        }
      }
    }

    // 1b. Check Kode Guru consistency within NIP group, file-level uniqueness, and DB uniqueness
    const distinctKodes = new Set(
      indices.map((i) => rowResults[i].kodeGuru).filter(Boolean)
    );
    let canonicalKodeGuru = "";
    if (distinctKodes.size > 1) {
      const msg = `Baris dengan NIP ${canonicalNip} memiliki Kode Guru yang berbeda-beda (${Array.from(distinctKodes).join(", ")}).`;
      groupErrors.push(msg);
      resolvedAction = "error";
      for (const i of indices) {
        rowResults[i].errors.push(msg);
        rowResults[i].fieldErrors.kodeGuru = "Kode tidak konsisten";
      }
    } else if (distinctKodes.size === 1) {
      canonicalKodeGuru = Array.from(distinctKodes)[0];
      if (/^\d{2}$/.test(canonicalKodeGuru)) {
        const claimants = kodeGuruClaims.get(canonicalKodeGuru);
        if (claimants && claimants.size > 1) {
          const msg = `Konflik dalam file: Kode Guru "${canonicalKodeGuru}" digunakan oleh lebih dari satu guru.`;
          groupErrors.push(msg);
          resolvedAction = "error";
          for (const i of indices) {
            rowResults[i].errors.push(msg);
            rowResults[i].fieldErrors.kodeGuru = "Kode Guru duplikat";
          }
        }

        const existingKodeOwner =
          context.existingUsersByKodeGuru?.get(canonicalKodeGuru) || null;
        if (
          existingKodeOwner &&
          (!existingAccount || existingKodeOwner.id !== existingAccount.id)
        ) {
          const msg = `Kode Guru "${canonicalKodeGuru}" sudah digunakan oleh guru lain (${existingKodeOwner.name}).`;
          groupErrors.push(msg);
          resolvedAction = "error";
          for (const i of indices) {
            rowResults[i].errors.push(msg);
            rowResults[i].fieldErrors.kodeGuru = "Sudah digunakan";
          }
        }

        if (
          existingAccount?.kodeGuru &&
          existingAccount.kodeGuru !== canonicalKodeGuru
        ) {
          const msg = `NIP ${canonicalNip} sudah memiliki Kode Guru "${existingAccount.kodeGuru}", berbeda dengan "${canonicalKodeGuru}".`;
          groupErrors.push(msg);
          resolvedAction = "error";
          for (const i of indices) {
            rowResults[i].errors.push(msg);
            rowResults[i].fieldErrors.kodeGuru = "Tidak cocok dengan akun";
          }
        }
      }
    }

    // 2. Check duplicate subject rows within this teacher's group
    const seenSubjectIds = new Map<string, number>();
    const existingSubjectIdSet = new Set(existingAccount?.subjectIds || []);
    const newSubjectIds: string[] = [];
    const newSubjectNames: string[] = [];
    const alreadyAssignedSubjectNames: string[] = [];

    for (const i of indices) {
      const row = rowResults[i];
      if (!row.matchedSubjectId || !row.matchedSubjectName) continue;
      if (seenSubjectIds.has(row.matchedSubjectId)) {
        const firstRowNum = seenSubjectIds.get(row.matchedSubjectId)!;
        const msg = `Mata pelajaran "${row.matchedSubjectName}" duplikat untuk NIP ${canonicalNip} (sudah ada di baris ${firstRowNum}).`;
        groupErrors.push(msg);
        row.errors.push(msg);
        row.fieldErrors.mataPelajaran = "Mapel duplikat";
      } else {
        seenSubjectIds.set(row.matchedSubjectId, row.rowNumber);
        if (existingSubjectIdSet.has(row.matchedSubjectId)) {
          alreadyAssignedSubjectNames.push(row.matchedSubjectName);
        } else {
          newSubjectIds.push(row.matchedSubjectId);
          newSubjectNames.push(row.matchedSubjectName);
        }
      }
    }

    // 3. Check Wali Kelas consistency & conflicts across rows, file, and DB
    const distinctRombels = new Map<string, string>();
    for (const i of indices) {
      const row = rowResults[i];
      if (row.matchedRombelId && row.matchedRombelName) {
        distinctRombels.set(row.matchedRombelId, row.matchedRombelName);
      }
    }

    let waliKelasId: string | null = null;
    let waliKelasName: string | null = null;
    let waliKelasAction: TeacherImportGroupSummary["waliKelasAction"] = "none";

    if (distinctRombels.size > 1) {
      const msg = `Satu guru (${canonicalNip}) tidak dapat ditugaskan ke lebih dari satu rombel Wali Kelas (${Array.from(distinctRombels.values()).join(", ")}).`;
      groupErrors.push(msg);
      waliKelasAction = "conflict";
      for (const i of indices) {
        if (rowResults[i].waliKelas) {
          rowResults[i].errors.push(msg);
          rowResults[i].fieldErrors.waliKelas = "Lebih dari 1 rombel";
        }
      }
    } else if (distinctRombels.size === 1) {
      const [targetRombelId, targetRombelName] = Array.from(
        distinctRombels.entries()
      )[0];
      waliKelasId = targetRombelId;
      waliKelasName = targetRombelName;

      // Cross-teacher claim in same file
      const claimants = rombelClaims.get(targetRombelId);
      if (claimants && claimants.size > 1) {
        const msg = `Konflik dalam file: Rombel "${targetRombelName}" ditetapkan sebagai Wali Kelas untuk lebih dari satu guru.`;
        groupErrors.push(msg);
        waliKelasAction = "conflict";
        for (const i of indices) {
          if (rowResults[i].matchedRombelId === targetRombelId) {
            rowResults[i].errors.push(msg);
            rowResults[i].fieldErrors.waliKelas = "Konflik antar baris";
          }
        }
      } else {
        const rombelDoc = rombelByName.get(normalizeTextKey(targetRombelName));
        if (
          rombelDoc?.homeroomTeacherId &&
          (!existingAccount ||
            rombelDoc.homeroomTeacherId !== existingAccount.id)
        ) {
          const msg = `Konflik Wali Kelas: Rombel "${targetRombelName}" sudah memiliki Wali Kelas aktif (${rombelDoc.homeroomTeacherName || "guru lain"}).`;
          groupErrors.push(msg);
          waliKelasAction = "conflict";
          for (const i of indices) {
            if (rowResults[i].matchedRombelId === targetRombelId) {
              rowResults[i].errors.push(msg);
              rowResults[i].fieldErrors.waliKelas = "Sudah ada Wali Kelas";
            }
          }
        } else if (
          existingAccount?.homeroomClassId &&
          existingAccount.homeroomClassId !== targetRombelId
        ) {
          const msg = `Konflik Wali Kelas: Guru "${existingAccount.name}" sudah menjadi Wali Kelas aktif di "${existingAccount.homeroomClassName || "rombel lain"}".`;
          groupErrors.push(msg);
          waliKelasAction = "conflict";
          for (const i of indices) {
            if (rowResults[i].matchedRombelId === targetRombelId) {
              rowResults[i].errors.push(msg);
              rowResults[i].fieldErrors.waliKelas = "Guru sudah jadi Walas";
            }
          }
        } else if (
          existingAccount?.homeroomClassId &&
          existingAccount.homeroomClassId === targetRombelId
        ) {
          waliKelasAction = "keep_existing";
        } else {
          waliKelasAction = "assign";
        }
      }
    }

    // Recompute row validity & group validity
    let allRowsValid = true;
    for (const i of indices) {
      const r = rowResults[i];
      r.isValid = r.errors.length === 0;
      r.status = r.isValid ? "VALID" : "ERROR";
      r.action = r.isValid ? resolvedAction : "error";
      if (!r.isValid) allRowsValid = false;
    }

    const groupValid = allRowsValid && groupErrors.length === 0;
    groups.push({
      nip: canonicalNip,
      kodeGuru: canonicalKodeGuru,
      namaGuru: existingAccount ? existingAccount.name : firstRow.namaGuru,
      action: groupValid ? resolvedAction : "error",
      existingTeacherId: existingAccount?.id || null,
      rowNumbers: indices.map((i) => rowResults[i].rowNumber),
      newSubjectIds,
      newSubjectNames,
      alreadyAssignedSubjectNames,
      waliKelasId,
      waliKelasName,
      waliKelasAction,
      isValid: groupValid,
      errors: Array.from(
        new Set([
          ...groupErrors,
          ...indices.flatMap((i) => rowResults[i].errors),
        ])
      ),
    });
  }

  // Rows missing NIP still need status updated cleanly (and check duplicate/DB Kode Guru)
  for (const r of rowResults) {
    if (!r.nip) {
      if (r.kodeGuru && /^\d{2}$/.test(r.kodeGuru)) {
        const claimants = kodeGuruClaims.get(r.kodeGuru);
        if (claimants && claimants.size > 1) {
          r.errors.push(
            `Konflik dalam file: Kode Guru "${r.kodeGuru}" digunakan oleh lebih dari satu guru.`
          );
          r.fieldErrors.kodeGuru = "Kode Guru duplikat";
        }
        const existingKodeOwner =
          context.existingUsersByKodeGuru?.get(r.kodeGuru) || null;
        if (existingKodeOwner) {
          r.errors.push(
            `Kode Guru "${r.kodeGuru}" sudah digunakan oleh guru lain (${existingKodeOwner.name}).`
          );
          r.fieldErrors.kodeGuru = "Sudah digunakan";
        }
      }
      r.isValid = false;
      r.status = "ERROR";
      r.action = "error";
    }
  }

  const validRows = rowResults.filter((r) => r.isValid).length;
  const invalidRows = rowResults.length - validRows;
  const newTeacherCount = groups.filter(
    (g) => g.isValid && g.action === "create"
  ).length;
  const existingTeacherUpdateCount = groups.filter(
    (g) => g.isValid && g.action === "update"
  ).length;
  const subjectAssignmentCount = groups
    .filter((g) => g.isValid)
    .reduce(
      (sum, g) =>
        sum + g.newSubjectNames.length + g.alreadyAssignedSubjectNames.length,
      0
    );
  const waliKelasAssignmentCount = groups.filter(
    (g) =>
      g.isValid &&
      (g.waliKelasAction === "assign" || g.waliKelasAction === "keep_existing")
  ).length;

  return {
    totalRows: rowResults.length,
    validRows,
    invalidRows,
    totalTeachers: groups.length,
    newTeacherCount,
    existingTeacherUpdateCount,
    subjectAssignmentCount,
    waliKelasAssignmentCount,
    canCommit: rowResults.length > 0 && invalidRows === 0,
    rows: rowResults,
    groups,
  };
}
