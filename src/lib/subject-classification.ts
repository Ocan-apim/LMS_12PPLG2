export const SUBJECT_CATEGORIES = ["Umum", "Khusus Jurusan"] as const;
export type SubjectCategory = (typeof SUBJECT_CATEGORIES)[number];
export type LegacySubjectCategory = SubjectCategory | "Kejuruan";

export const VALID_APPLICABLE_GRADES = [10, 11, 12] as const;
export type ApplicableGrade = (typeof VALID_APPLICABLE_GRADES)[number];

const GRADE_ROMAN_MAP: Record<number, string> = {
  10: "X",
  11: "XI",
  12: "XII",
};

const VALID_GRADE_TOKEN_REGEX = /^(10|11|12)$/;

/**
 * Normalizes legacy ("Kejuruan") and canonical ("Khusus Jurusan" / "Umum") category labels.
 */
export function normalizeSubjectCategory(
  category?: string | null
): SubjectCategory {
  if (category === "Khusus Jurusan" || category === "Kejuruan") {
    return "Khusus Jurusan";
  }
  return "Umum";
}

/**
 * Returns true if the category represents a jurusan-specific subject
 * (supports both canonical "Khusus Jurusan" and legacy "Kejuruan" records).
 */
export function isSpecialSubjectCategory(category?: string | null): boolean {
  return category === "Khusus Jurusan" || category === "Kejuruan";
}

/**
 * Parses and validates comma-separated grade levels ("10,11,12") or a numeric array
 * into a sorted, unique array of numeric grades from [10, 11, 12].
 */
export function parseApplicableGrades(input: unknown): {
  grades: ApplicableGrade[];
  error?: string;
  fieldError?: string;
} {
  if (Array.isArray(input)) {
    if (input.length === 0) {
      return {
        grades: [],
        error: "Jenjang wajib diisi (minimal 1 tingkat: 10, 11, atau 12).",
        fieldError: "Wajib diisi",
      };
    }

    const seen = new Set<ApplicableGrade>();
    for (const item of input) {
      const token = String(item ?? "").trim();
      if (!VALID_GRADE_TOKEN_REGEX.test(token)) {
        return {
          grades: [],
          error: `Jenjang tidak valid ("${token}"). Hanya tingkat 10, 11, atau 12 yang diperbolehkan.`,
          fieldError: "Jenjang tidak valid",
        };
      }
      const num = Number(token) as ApplicableGrade;
      if (seen.has(num)) {
        return {
          grades: [],
          error: `Jenjang ${num} duplikat pada baris mata pelajaran yang sama.`,
          fieldError: "Jenjang duplikat",
        };
      }
      seen.add(num);
    }

    return {
      grades: Array.from(seen).sort((a, b) => a - b) as ApplicableGrade[],
    };
  }

  const raw = String(input ?? "").trim();
  if (!raw) {
    return {
      grades: [],
      error: "Jenjang wajib diisi (minimal 1 tingkat: 10, 11, atau 12).",
      fieldError: "Wajib diisi",
    };
  }

  const tokens = raw.split(",").map((t) => t.trim());
  if (tokens.some((t) => t === "")) {
    return {
      grades: [],
      error:
        "Format Jenjang tidak valid (terdapat koma berlebih atau kosong).",
      fieldError: "Format koma tidak valid",
    };
  }

  const seen = new Set<ApplicableGrade>();
  for (const token of tokens) {
    if (!VALID_GRADE_TOKEN_REGEX.test(token)) {
      return {
        grades: [],
        error: `Jenjang tidak valid ("${token}"). Hanya tingkat 10, 11, atau 12 yang diperbolehkan.`,
        fieldError: "Jenjang tidak valid",
      };
    }
    const num = Number(token) as ApplicableGrade;
    if (seen.has(num)) {
      return {
        grades: [],
        error: `Jenjang ${num} duplikat pada baris mata pelajaran yang sama.`,
        fieldError: "Jenjang duplikat",
      };
    }
    seen.add(num);
  }

  return {
    grades: Array.from(seen).sort((a, b) => a - b) as ApplicableGrade[],
  };
}

/**
 * Formats a numeric grade (10, 11, 12) into its Roman numeral label (X, XI, XII).
 */
export function formatGradeRoman(grade: number): string {
  return GRADE_ROMAN_MAP[grade] || String(grade);
}

/**
 * Formats an array of numeric grades into a readable label like "X, XI, XII".
 */
export function formatApplicableGradesLabel(grades?: number[] | null): string {
  if (!Array.isArray(grades) || grades.length === 0) return "—";
  const sorted = [...grades].sort((a, b) => a - b);
  return sorted.map(formatGradeRoman).join(", ");
}

/**
 * Resolves the effective applicable grades for a subject document, supporting both
 * the new structured `applicableGrades` array and the legacy `grade` string field.
 */
export function getSubjectApplicableGrades(subject: {
  applicableGrades?: number[] | null;
  grade?: string | null;
}): ApplicableGrade[] {
  if (
    Array.isArray(subject.applicableGrades) &&
    subject.applicableGrades.length > 0
  ) {
    const valid = subject.applicableGrades.filter(
      (g): g is ApplicableGrade => g === 10 || g === 11 || g === 12
    );
    if (valid.length > 0) {
      return Array.from(new Set(valid)).sort((a, b) => a - b);
    }
  }

  const legacyGrade = String(subject.grade || "").trim();
  if (!legacyGrade || legacyGrade.toLowerCase() === "semua") {
    return [10, 11, 12];
  }

  const parsed = parseApplicableGrades(legacyGrade);
  if (parsed.grades.length > 0) {
    return parsed.grades;
  }

  return [];
}

/**
 * Pure applicability check for future Penugasan Mapel filtering:
 * Given a jurusan (departmentId) and grade (10 | 11 | 12), returns true if the subject
 * is either:
 * - Umum and applicable to `grade`, OR
 * - Khusus Jurusan (or legacy Kejuruan) belonging to `departmentId` and applicable to `grade`.
 */
export function isSubjectApplicableTo(
  subject: {
    category?: string | null;
    departmentId?: { _id?: unknown } | string | unknown;
    applicableGrades?: number[] | null;
    grade?: string | null;
    isActive?: boolean;
  },
  params: { departmentId: string; grade: ApplicableGrade }
): boolean {
  if (subject.isActive === false) return false;

  const grades = getSubjectApplicableGrades(subject);
  if (!grades.includes(params.grade)) return false;

  if (!isSpecialSubjectCategory(subject.category)) {
    return true;
  }

  const rawDept = subject.departmentId;
  const subDeptId =
    rawDept && typeof rawDept === "object" && "_id" in rawDept
      ? String((rawDept as { _id: unknown })._id)
      : rawDept
        ? String(rawDept)
        : "";

  return Boolean(subDeptId) && subDeptId === String(params.departmentId);
}

/**
 * Builds a MongoDB query filter for retrieving subjects applicable to a given
 * departmentId and grade (10, 11, or 12), compatible with both new and legacy records.
 */
export function buildSubjectApplicabilityMongoFilter(params: {
  departmentId: string;
  grade: ApplicableGrade;
}): Record<string, unknown> {
  const gradeStr = String(params.grade);
  const gradeTokenRegex = `(^|[,\\s])${gradeStr}([,\\s]|$)`;
  const gradeCondition = {
    $or: [
      { applicableGrades: params.grade },
      {
        $and: [
          {
            $or: [
              { applicableGrades: { $exists: false } },
              { applicableGrades: null },
              { applicableGrades: { $size: 0 } },
            ],
          },
          {
            $or: [
              { grade: { $exists: false } },
              { grade: null },
              { grade: "" },
              { grade: { $regex: "^\\s*semua\\s*$", $options: "i" } },
              { grade: { $regex: gradeTokenRegex } },
            ],
          },
        ],
      },
    ],
  };

  const categoryCondition = {
    $or: [
      { category: { $nin: ["Khusus Jurusan", "Kejuruan"] } },
      {
        category: { $in: ["Khusus Jurusan", "Kejuruan"] },
        departmentId: params.departmentId,
      },
    ],
  };

  return {
    isActive: true,
    $and: [gradeCondition, categoryCondition],
  };
}
