export interface StudentImportDepartmentRef {
  code: string;
  name: string;
}

export interface StudentImportRowInput {
  index?: number;
  name?: string;
  nis?: string;
  nisn?: string;
  kelas?: string;
  jurusan?: string;
  rombel?: string | number;
  kelamin?: string;
  tempatLahir?: string;
  tanggalLahir?: string;
}

export const NIS_EXACT_REGEX = /^\d{9}$/;
export const NISN_EXACT_REGEX = /^\d{10}$/;

const NAME_WORD_REGEX = /^\p{Lu}[\p{Ll}'’.-]*$/u;

/**
 * Validates that every word in a student's name begins with an uppercase letter
 * followed by lowercase letters (e.g., "Maulana Rizky").
 */
export function isValidStudentNameCapitalization(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  const words = trimmed.split(/\s+/);
  return words.every((word) => NAME_WORD_REGEX.test(word));
}

export function normalizeStudentGrade(val?: string): "X" | "XI" | "XII" | null {
  if (!val) return null;
  const upper = val.toString().trim().toUpperCase();
  if (upper === "X" || upper === "10" || upper === "KELAS 10" || upper === "KELAS X") return "X";
  if (upper === "XI" || upper === "11" || upper === "KELAS 11" || upper === "KELAS XI") return "XI";
  if (upper === "XII" || upper === "12" || upper === "KELAS 12" || upper === "KELAS XII") return "XII";
  return null;
}

export function normalizeStudentGender(val?: string): "Laki-laki" | "Perempuan" | null {
  if (!val) return null;
  const s = val.toString().trim().toLowerCase();
  if (s === "laki-laki" || s === "laki" || s === "l" || s === "pria" || s === "male") return "Laki-laki";
  if (s === "perempuan" || s === "p" || s === "wanita" || s === "female") return "Perempuan";
  return null;
}

export function parseDMYDateStrict(dmy?: string): Date | null {
  if (!dmy || typeof dmy !== "string") return null;
  const match = dmy.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!match) return null;
  const day = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const year = parseInt(match[3], 10);
  if (month < 1 || month > 12 || year < 1950 || year > 2030 || day < 1 || day > 31) {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function cleanStudentIdentifier(val: unknown): string {
  if (val === undefined || val === null) return "";
  return val.toString().trim().replace(/\.0+$/, "");
}

export function validateStudentImportRow(
  r: StudentImportRowInput,
  options?: {
    otherRows?: Array<{ index?: number; name?: string; nis?: string; nisn?: string }>;
    validDepartments?: StudentImportDepartmentRef[];
  }
) {
  const errors: string[] = [];
  const fieldErrors: Record<string, string> = {};

  const cleanName = r.name?.toString().trim() || "";
  const cleanNis = cleanStudentIdentifier(r.nis);
  const cleanNisn = cleanStudentIdentifier(r.nisn);
  const rawKelas = r.kelas?.toString().trim() || "";
  const normalizedKelas = normalizeStudentGrade(rawKelas);
  const cleanJurusan = r.jurusan?.toString().trim().toUpperCase() || "";
  const cleanRombel = r.rombel?.toString().trim() || "";
  const rawKelamin = r.kelamin?.toString().trim() || "";
  const normalizedKelamin = normalizeStudentGender(rawKelamin);
  const cleanTempatLahir = r.tempatLahir?.toString().trim() || "";
  const cleanTanggalLahir = r.tanggalLahir?.toString().trim() || "";

  // 1. Nama Lengkap (required + strict capitalization)
  if (!cleanName) {
    errors.push("Nama siswa wajib diisi");
    fieldErrors.name = "Nama wajib diisi";
  } else if (!isValidStudentNameCapitalization(cleanName)) {
    errors.push(
      "Format kapitalisasi nama tidak valid: setiap kata harus diawali huruf kapital diikuti huruf kecil (contoh: Maulana Rizky)"
    );
    fieldErrors.name = "Kapitalisasi nama tidak valid";
  }

  // 2. NIS (exact 9 numeric digits, no auto-padding)
  if (!cleanNis) {
    errors.push("NIS wajib diisi");
    fieldErrors.nis = "NIS wajib diisi";
  } else if (!NIS_EXACT_REGEX.test(cleanNis)) {
    errors.push("NIS harus terdiri dari tepat 9 digit angka.");
    fieldErrors.nis = "NIS harus tepat 9 digit";
  } else if (options?.otherRows) {
    const duplicateRow = options.otherRows.find(
      (o) => cleanStudentIdentifier(o.nis) === cleanNis
    );
    if (duplicateRow) {
      const studentLabel = cleanName || "namasiswa";
      const dupLabel = duplicateRow.name?.trim() || "siti budi";
      const msg = `Siswa: "${dupLabel}" dengan "${studentLabel}" memiliki nis yang sama! Akun "${studentLabel}" gagal diunggah.`;
      errors.push(msg);
      fieldErrors.nis = "NIS duplikat";
    }
  }

  // 3. NISN (exact 10 numeric digits, no auto-padding)
  if (!cleanNisn) {
    errors.push("NISN wajib diisi");
    fieldErrors.nisn = "NISN wajib diisi";
  } else if (!NISN_EXACT_REGEX.test(cleanNisn)) {
    errors.push("NISN harus terdiri dari tepat 10 digit angka.");
    fieldErrors.nisn = "NISN harus tepat 10 digit";
  } else if (options?.otherRows) {
    const duplicateRow = options.otherRows.find(
      (o) => cleanStudentIdentifier(o.nisn) === cleanNisn
    );
    if (duplicateRow) {
      const studentLabel = cleanName || "namasiswa";
      const dupLabel = duplicateRow.name?.trim() || "siti budi";
      const msg = `Siswa: "${dupLabel}" dengan "${studentLabel}" memiliki nisn yang sama! Akun "${studentLabel}" gagal diunggah.`;
      errors.push(msg);
      fieldErrors.nisn = "NISN duplikat";
    }
  }

  // 4. Kelas (X, XI, XII)
  if (!rawKelas) {
    errors.push("Kelas wajib diisi");
    fieldErrors.kelas = "Kelas wajib diisi";
  } else if (!normalizedKelas) {
    errors.push("Kelas harus salah satu dari X, XI, atau XII");
    fieldErrors.kelas = "Harus X, XI, atau XII";
  }

  // 5. Jurusan (authoritative Department list when provided)
  if (!cleanJurusan) {
    errors.push("Jurusan wajib diisi");
    fieldErrors.jurusan = "Jurusan wajib diisi";
  } else if (options?.validDepartments && options.validDepartments.length > 0) {
    const matched = options.validDepartments.some(
      (d) =>
        d.code.toUpperCase().trim() === cleanJurusan ||
        d.name.toUpperCase().trim() === cleanJurusan
    );
    if (!matched) {
      errors.push(`Jurusan "${cleanJurusan}" tidak terdaftar`);
      fieldErrors.jurusan = "Jurusan tidak terdaftar";
    }
  }

  // 6. Rombel
  const rombelNum = parseInt(cleanRombel, 10);
  if (!cleanRombel) {
    errors.push("Rombel wajib diisi");
    fieldErrors.rombel = "Rombel wajib diisi";
  } else if (isNaN(rombelNum) || rombelNum < 1 || !/^\d+$/.test(cleanRombel)) {
    errors.push("Rombel harus berupa angka rombel");
    fieldErrors.rombel = "Harus berupa angka";
  }

  // 7. Kelamin
  if (!rawKelamin) {
    errors.push("Jenis kelamin wajib diisi");
    fieldErrors.kelamin = "Jenis kelamin wajib diisi";
  } else if (!normalizedKelamin) {
    errors.push("Jenis kelamin harus Laki-laki atau Perempuan");
    fieldErrors.kelamin = "Harus Laki-laki / Perempuan";
  }

  // 8. Tempat Lahir
  if (!cleanTempatLahir) {
    errors.push("Tempat lahir wajib diisi");
    fieldErrors.tempatLahir = "Tempat lahir wajib diisi";
  } else if (/\d/.test(cleanTempatLahir)) {
    errors.push(
      "Tempat lahir tidak boleh mengandung angka, harus berupa teks nama kota/daerah"
    );
    fieldErrors.tempatLahir = "Tidak boleh angka";
  }

  // 9. Tanggal Lahir
  const parsedDate = parseDMYDateStrict(cleanTanggalLahir);
  if (!cleanTanggalLahir) {
    errors.push("Tanggal lahir wajib diisi");
    fieldErrors.tanggalLahir = "Tanggal lahir wajib diisi";
  } else if (!parsedDate) {
    errors.push("Format tanggal lahir harus DD/MM/YYYY (contoh: 29/02/2000)");
    fieldErrors.tanggalLahir = "Format harus DD/MM/YYYY";
  }

  const isValid = errors.length === 0;
  return {
    isValid,
    status: isValid ? ("VALID" as const) : ("ERROR" as const),
    errors,
    fieldErrors,
    parsedDate,
  };
}
