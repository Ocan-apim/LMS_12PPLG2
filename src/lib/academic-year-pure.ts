export type AcademicYearStatus = "Persiapan" | "Aktif" | "Arsip";

export function resolveAcademicYearStatus(ay: {
  isActive?: boolean;
  status?: string | null;
}): AcademicYearStatus {
  if (ay.isActive) return "Aktif";
  if (ay.status === "Arsip" || ay.status === "Persiapan") return ay.status;
  return "Arsip";
}

export function formatAcademicYearLabel(ay: {
  name: string;
  semester: "Ganjil" | "Genap";
}): string {
  return `${ay.name} - ${ay.semester}`;
}

export function normalizeAngkatan(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  const match = s.match(/^(\d{4}\s*\/\s*\d{4})/);
  return match ? match[1].replace(/\s+/g, "") : s;
}

export function proposeNextGrade(
  currentGrade: string
): { nextGrade: "10" | "11" | "12" | "LULUS"; isGraduatingCandidate: boolean } {
  const g = String(currentGrade || "").trim().toUpperCase();
  if (g === "10" || g === "X") {
    return { nextGrade: "11", isGraduatingCandidate: false };
  }
  if (g === "11" || g === "XI") {
    return { nextGrade: "12", isGraduatingCandidate: false };
  }
  return { nextGrade: "LULUS", isGraduatingCandidate: true };
}

export type PromotionActionType =
  | "naik_kelas"
  | "lulus"
  | "pindah_keluar";

export const ALLOWED_PROMOTION_ACTIONS: readonly PromotionActionType[] = [
  "naik_kelas",
  "lulus",
  "pindah_keluar",
] as const;

export function parseParallelNumber(
  className?: string | null,
  explicitParallel?: number | null
): number {
  if (typeof explicitParallel === "number" && Number.isFinite(explicitParallel) && explicitParallel > 0) {
    return explicitParallel;
  }
  const match = String(className || "").trim().match(/(\d+)\s*$/);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 1;
}

export function gradeToRoman(grade: string): "X" | "XI" | "XII" {
  const g = String(grade || "").trim().toUpperCase();
  if (g === "11" || g === "XI") return "XI";
  if (g === "12" || g === "XII") return "XII";
  return "X";
}

export function buildExpectedNextClassName(params: {
  sourceGrade: string;
  sourceClassName: string;
  departmentCode?: string | null;
  parallelNumber: number;
}): string | null {
  const proposal = proposeNextGrade(params.sourceGrade);
  if (proposal.isGraduatingCandidate || proposal.nextGrade === "LULUS") {
    return null;
  }
  const nextRoman = gradeToRoman(proposal.nextGrade);
  const trimmed = String(params.sourceClassName || "").trim();
  if (/^(XII|XI|X)\s+/i.test(trimmed)) {
    return trimmed.replace(/^(XII|XI|X)\s+/i, `${nextRoman} `);
  }
  const deptPart = String(params.departmentCode || "").trim();
  return deptPart
    ? `${nextRoman} ${deptPart} ${params.parallelNumber}`
    : `${nextRoman} ${params.parallelNumber}`;
}

export interface RombelLookupItem {
  _id: string;
  name: string;
  grade: string;
  departmentId?: string | null;
  departmentCode?: string | null;
  parallelNumber?: number | null;
}

export function resolveDestinationClassroom(params: {
  sourceGrade: string;
  sourceClassName: string;
  sourceDepartmentId?: string | null;
  sourceDepartmentCode?: string | null;
  sourceParallelNumber?: number | null;
  rombels: RombelLookupItem[];
}): {
  nextGrade: "11" | "12" | null;
  expectedClassName: string | null;
  destinationRombel: RombelLookupItem | null;
} {
  const proposal = proposeNextGrade(params.sourceGrade);
  if (proposal.isGraduatingCandidate || proposal.nextGrade === "LULUS") {
    return {
      nextGrade: null,
      expectedClassName: null,
      destinationRombel: null,
    };
  }

  const nextGrade = proposal.nextGrade as "11" | "12";
  const parallelNumber = parseParallelNumber(
    params.sourceClassName,
    params.sourceParallelNumber
  );
  const deptId = String(params.sourceDepartmentId || "");
  const expectedClassName = buildExpectedNextClassName({
    sourceGrade: params.sourceGrade,
    sourceClassName: params.sourceClassName,
    departmentCode: params.sourceDepartmentCode,
    parallelNumber,
  });

  const matched =
    params.rombels.find((r) => {
      if (String(r.grade) !== nextGrade) return false;
      const rDeptId = String(r.departmentId || "");
      if (deptId && rDeptId !== deptId) return false;
      if (!deptId && rDeptId) return false;
      const rParallel = parseParallelNumber(r.name, r.parallelNumber);
      return rParallel === parallelNumber;
    }) || null;

  return {
    nextGrade,
    expectedClassName,
    destinationRombel: matched,
  };
}

export function validatePromotionEntry(params: {
  action: string;
  sourceGrade: "10" | "11" | "12";
  targetClassId?: string | null;
  expectedClassName?: string | null;
}): { valid: boolean; message?: string } {
  if (
    params.action !== "naik_kelas" &&
    params.action !== "lulus" &&
    params.action !== "pindah_keluar"
  ) {
    return {
      valid: false,
      message:
        "Keputusan transisi siswa hanya boleh Naik Kelas, Lulus, atau Pindah Keluar.",
    };
  }

  if (params.action === "pindah_keluar") {
    return { valid: true };
  }

  if (params.action === "lulus") {
    if (params.sourceGrade !== "12") {
      return {
        valid: false,
        message: "Hanya siswa kelas XII yang memenuhi syarat untuk status Lulus.",
      };
    }
    return { valid: true };
  }

  // action === "naik_kelas"
  if (params.sourceGrade === "12") {
    return {
      valid: false,
      message:
        "Siswa kelas XII tidak dapat memilih Naik Kelas karena tidak ada jenjang berikutnya.",
    };
  }

  if (!params.targetClassId) {
    return {
      valid: false,
      message: params.expectedClassName
        ? `Kelas tujuan "${params.expectedClassName}" belum tersedia atau belum dikonfigurasi pada struktur rombel.`
        : "Kelas tujuan tidak ditemukan atau belum dikonfigurasi.",
    };
  }

  return { valid: true };
}

export type TeacherAssignmentContinuityStatus =
  | "Dipertahankan"
  | "Diubah"
  | "Baru"
  | "Dihapus";

export interface AssignmentContinuityKey {
  subjectId: string;
  classId: string;
  teacherId: string;
  subjectName?: string;
  className?: string;
  teacherName?: string;
}

export function computeTeacherAssignmentContinuity(
  sourceAssignments: AssignmentContinuityKey[],
  targetAssignments: AssignmentContinuityKey[]
): Array<{
  subjectId: string;
  classId: string;
  subjectName: string;
  className: string;
  sourceTeacherId: string | null;
  sourceTeacherName: string | null;
  targetTeacherId: string | null;
  targetTeacherName: string | null;
  status: TeacherAssignmentContinuityStatus;
}> {
  const sourceByPair = new Map<string, AssignmentContinuityKey>();
  for (const s of sourceAssignments) {
    sourceByPair.set(`${s.subjectId}__${s.classId}`, s);
  }

  const targetByPair = new Map<string, AssignmentContinuityKey>();
  for (const t of targetAssignments) {
    targetByPair.set(`${t.subjectId}__${t.classId}`, t);
  }

  const allKeys = new Set<string>([
    ...sourceByPair.keys(),
    ...targetByPair.keys(),
  ]);

  const rows: Array<{
    subjectId: string;
    classId: string;
    subjectName: string;
    className: string;
    sourceTeacherId: string | null;
    sourceTeacherName: string | null;
    targetTeacherId: string | null;
    targetTeacherName: string | null;
    status: TeacherAssignmentContinuityStatus;
  }> = [];

  for (const key of allKeys) {
    const src = sourceByPair.get(key);
    const tgt = targetByPair.get(key);

    let status: TeacherAssignmentContinuityStatus = "Dipertahankan";
    if (src && !tgt) {
      status = "Dihapus";
    } else if (!src && tgt) {
      status = "Baru";
    } else if (src && tgt && src.teacherId !== tgt.teacherId) {
      status = "Diubah";
    }

    const ref = tgt || src!;
    rows.push({
      subjectId: ref.subjectId,
      classId: ref.classId,
      subjectName: ref.subjectName || "Mata Pelajaran",
      className: ref.className || "Rombel",
      sourceTeacherId: src?.teacherId || null,
      sourceTeacherName: src?.teacherName || null,
      targetTeacherId: tgt?.teacherId || null,
      targetTeacherName: tgt?.teacherName || null,
      status,
    });
  }

  return rows.sort((a, b) => {
    const c = a.className.localeCompare(b.className, "id");
    if (c !== 0) return c;
    return a.subjectName.localeCompare(b.subjectName, "id");
  });
}
