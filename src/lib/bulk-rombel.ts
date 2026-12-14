export const ROMAN_BY_GRADE: Record<
  string,
  { grade: "10" | "11" | "12"; roman: string }
> = {
  "10": { grade: "10", roman: "X" },
  X: { grade: "10", roman: "X" },
  "11": { grade: "11", roman: "XI" },
  XI: { grade: "11", roman: "XI" },
  "12": { grade: "12", roman: "XII" },
  XII: { grade: "12", roman: "XII" },
};

export const MIN_BULK_ROMBEL_COUNT = 1;
export const MAX_BULK_ROMBEL_COUNT = 20;
export const MIN_ROMBEL_CAPACITY = 10;
export const MAX_ROMBEL_CAPACITY = 50;

export interface ExistingClassSummary {
  _id?: string;
  name: string;
  grade: string;
  departmentId?: string | null;
  parallelNumber?: number;
  isActive?: boolean;
  homeroomTeacherId?: string | null;
}

export interface GeneratedRombelSlot {
  parallelNumber: number;
  name: string;
}

export function normalizeGrade(
  grade: string
): { grade: "10" | "11" | "12"; roman: string } | null {
  const key = String(grade || "").trim().toUpperCase();
  return ROMAN_BY_GRADE[key] ?? null;
}

export function generateRombelName(
  grade: string,
  deptCode: string,
  parallelNumber: number
): string {
  const entry = normalizeGrade(grade);
  const roman = entry ? entry.roman : String(grade || "").trim().toUpperCase();
  const cleanCode = String(deptCode || "").trim().toUpperCase();
  return `${roman} ${cleanCode} ${parallelNumber}`;
}

/**
 * Generates the next `count` unique rombel slots for a `(grade, departmentId)`
 * group, continuing after the highest existing parallel number and skipping
 * any name that already exists (active or archived) so archived rombels are
 * never overwritten or reactivated.
 */
export function generateNextRombels(params: {
  grade: string;
  departmentId: string;
  departmentCode: string;
  count: number;
  existingClasses: ExistingClassSummary[];
}): GeneratedRombelSlot[] {
  const { grade, departmentId, departmentCode, count, existingClasses } = params;
  const gradeEntry = normalizeGrade(grade);
  if (!gradeEntry || !departmentCode || !Number.isInteger(count) || count < 1) {
    return [];
  }

  const cleanCode = departmentCode.trim().toUpperCase();
  const prefix = `${gradeEntry.roman} ${cleanCode} `;
  const namePattern = new RegExp(
    `^${gradeEntry.roman}\\s+${escapeRegExp(cleanCode)}\\s+(\\d+)$`,
    "i"
  );

  const existingNames = new Set<string>();
  let maxParallel = 0;

  for (const cls of existingClasses) {
    const clsName = String(cls.name || "").trim();
    if (clsName) {
      existingNames.add(clsName.toUpperCase());
    }

    const sameGroup =
      cls.grade === gradeEntry.grade &&
      cls.departmentId &&
      String(cls.departmentId) === String(departmentId);

    const match = clsName.match(namePattern);
    if (sameGroup || match) {
      const fromParallel =
        typeof cls.parallelNumber === "number" &&
        Number.isInteger(cls.parallelNumber) &&
        cls.parallelNumber > 0
          ? cls.parallelNumber
          : 0;
      const fromName = match ? parseInt(match[1], 10) : 0;
      const candidate = Math.max(fromParallel, Number.isFinite(fromName) ? fromName : 0);
      if (candidate > maxParallel) {
        maxParallel = candidate;
      }
    }
  }

  const slots: GeneratedRombelSlot[] = [];
  let nextNum = maxParallel + 1;
  while (slots.length < count) {
    const candidateName = `${prefix}${nextNum}`;
    if (!existingNames.has(candidateName.toUpperCase())) {
      slots.push({ parallelNumber: nextNum, name: candidateName });
      existingNames.add(candidateName.toUpperCase());
    }
    nextNum += 1;
  }

  return slots;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
