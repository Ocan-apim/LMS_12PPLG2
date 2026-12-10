export const KODE_GURU_REGEX = /^\d{2}$/;

/**
 * Validates a Kode Guru value as a strict 2-digit numeric string (e.g., "04", "88").
 * Never pads, truncates, or coerces numbers into leading-zero strings.
 */
export function validateKodeGuru(raw: unknown): {
  valid: boolean;
  value: string;
  error?: string;
} {
  if (raw === undefined || raw === null) {
    return { valid: false, value: "", error: "Kode Guru wajib diisi." };
  }
  if (typeof raw !== "string") {
    return {
      valid: false,
      value: String(raw).trim(),
      error: "Kode Guru harus berupa teks tepat 2 digit angka (contoh: 04, 88).",
    };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, value: "", error: "Kode Guru wajib diisi." };
  }

  if (!KODE_GURU_REGEX.test(trimmed)) {
    return {
      valid: false,
      value: trimmed,
      error: "Kode Guru harus terdiri dari tepat 2 digit angka (contoh: 04, 88).",
    };
  }

  return { valid: true, value: trimmed };
}

/**
 * Formats a teacher's display label with their Kode Guru when available,
 * e.g. "Miss C (88)" or "Pak Budi, S.Pd (04)".
 */
export function formatTeacherWithKode(teacher: {
  name: string;
  degree?: string | null;
  kodeGuru?: string | null;
}): string {
  const baseName = teacher.degree
    ? `${teacher.name}, ${teacher.degree}`
    : teacher.name;
  return teacher.kodeGuru ? `${baseName} (${teacher.kodeGuru})` : baseName;
}
