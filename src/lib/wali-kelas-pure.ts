import * as XLSX from "xlsx";

export type PureHomeroomClassInfo = {
  id: string;
  name: string;
  grade: string;
  academicYear: string;
  studentCount: number;
};

export type PureAcademicPeriodOption = {
  academicYear: string;
  semester: "Ganjil" | "Genap";
  label: string;
  isActive: boolean;
};

export type PureAssessmentGradeItem = {
  id: string;
  title: string;
  kind: "tugas" | "kuis";
  score: number | null;
  rawScore: number | null;
  maxRawScore: number | null;
  status: "graded" | "pending_manual" | "submitted" | "missing";
  submittedAt: string | null;
  gradedAt: string | null;
  dueDate: string | null;
  feedback: string | null;
};

export type PureStudentSubjectAcademicRecord = {
  subjectId: string;
  subjectName: string;
  subjectCode: string | null;
  teacherName: string;
  academicYear: string;
  courseClassIds: string[];
  assignmentAverage: number | null;
  quizAverage: number | null;
  assessmentAverage: number | null;
  officialFinalGrade: number | null;
  gradedAssignmentCount: number;
  totalAssignmentCount: number;
  gradedQuizCount: number;
  totalQuizCount: number;
  completedAssessmentCount: number;
  academicProgress: number;
  pendingCount: number;
  status: "complete" | "partial" | "no_grades" | "no_assessments";
  assignments: PureAssessmentGradeItem[];
  quizzes: PureAssessmentGradeItem[];
};

export type PureStudentAcademicRecord = {
  studentId: string;
  name: string;
  nis: string | null;
  nisn: string | null;
  gender: string | null;
  birthPlace: string | null;
  birthDate: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  avatar: string | null;
  overallAverage: number | null;
  assignmentAverage: number | null;
  quizAverage: number | null;
  gradedSubjectCount: number;
  totalSubjectCount: number;
  gradedAssessmentCount: number;
  totalAssessmentCount: number;
  pendingAssessmentCount: number;
  completenessStatus: "lengkap" | "sebagian" | "belum_ada_nilai";
  subjects: PureStudentSubjectAcademicRecord[];
};

export type PureSubjectSummaryRecord = {
  subjectId: string;
  subjectName: string;
  subjectCode: string | null;
  teacherName: string;
  academicYear: string;
  assignmentAverage: number | null;
  quizAverage: number | null;
  assessmentAverage: number | null;
  gradedStudentCount: number;
  totalStudentCount: number;
  totalAssignmentCount: number;
  totalQuizCount: number;
  hasOfficialFinalGrades: boolean;
};

export type PureRankingEntry = {
  studentId: string;
  studentName: string;
  nis: string | null;
  nisn: string | null;
  rank: number | null;
  isTied: boolean;
  officialFinalAverage: number | null;
  officialSubjectsCompleted: number;
  totalSubjects: number;
  assessmentAverageReference: number | null;
  gradedAssessmentSubjects: number;
  readinessStatus: "ready" | "incomplete" | "unavailable";
  missingSubjects: string[];
};

export type PureWaliKelasDatasetInput = {
  homeroomClass: PureHomeroomClassInfo;
  appliedFilters: {
    academicYear: string;
    semester: string;
    subjectId: string | null;
    studentId: string | null;
  };
  availableAcademicYears: string[];
  availableSemesters: Array<"Ganjil" | "Genap">;
  subjects: PureSubjectSummaryRecord[];
  students: PureStudentAcademicRecord[];
  gradingPolicy: {
    officialFinalGradesSupported: boolean;
    sourceDescription: string;
    calculationNote: string;
  };
};

export type WaliKelasClassGradesStudentRow = {
  studentId: string;
  studentName: string;
  nis: string | null;
  nisn: string | null;
  assignmentAverage: number | null;
  quizAverage: number | null;
  average: number | null;
  officialFinalGrade: number | null;
  academicProgress: number;
  gradedAssignmentCount: number;
  totalAssignmentCount: number;
  gradedQuizCount: number;
  totalQuizCount: number;
  status: PureStudentSubjectAcademicRecord["status"];
};

export type WaliKelasClassGradesPayload = {
  homeroomClass: PureHomeroomClassInfo;
  appliedFilters: {
    academicYear: string;
    semester: string;
    subjectId: string | null;
  };
  availableAcademicYears: string[];
  availableSemesters: Array<"Ganjil" | "Genap">;
  subjectsList: PureSubjectSummaryRecord[];
  selectedSubject: PureSubjectSummaryRecord | null;
  classInfo: {
    id: string;
    name: string;
    grade: string;
    academicYear: string;
    totalStudents: number;
  };
  summary: {
    average: number | null;
    assignmentAverage: number | null;
    quizAverage: number | null;
    distribution: {
      A: number;
      B: number;
      C: number;
      D: number;
      incomplete: number;
    };
    academicProgress: number;
  };
  students: WaliKelasClassGradesStudentRow[];
  gradingPolicy: PureWaliKelasDatasetInput["gradingPolicy"];
};

/**
 * Checks whether a request explicitly targets a rombel ID different from the
 * authenticated Wali Kelas's assigned rombel.
 */
export function isForeignRombelRequested(
  url: string,
  assignedRombelId: string
): boolean {
  const { searchParams } = new URL(url);
  const requestedRombelId =
    searchParams.get("classId") || searchParams.get("rombelId");
  return Boolean(
    requestedRombelId && requestedRombelId.trim() !== assignedRombelId
  );
}

/**
 * Pure ranking helper using Standard Competition Ranking ("1, 1, 3").
 * - Only students with complete official final grades across all subjects receive a rank.
 * - Students with identical rounded final averages share the same rank, and the next
 *   rank skips by the count of tied students (e.g. 1, 1, 3).
 * - Incomplete students never receive a fabricated rank (rank = null).
 */
export function computeStandardCompetitionRanking(
  candidates: Array<{
    studentId: string;
    studentName: string;
    nis: string | null;
    nisn: string | null;
    officialFinalAverage: number | null;
    officialSubjectsCompleted: number;
    totalSubjects: number;
    assessmentAverageReference: number | null;
    gradedAssessmentSubjects: number;
    missingSubjects: string[];
  }>,
  officialFinalGradesSupported: boolean
): PureRankingEntry[] {
  const eligible = officialFinalGradesSupported
    ? candidates
        .filter(
          (c) =>
            c.totalSubjects > 0 &&
            c.officialSubjectsCompleted === c.totalSubjects &&
            c.officialFinalAverage !== null
        )
        .sort((a, b) => {
          const scoreDiff =
            (b.officialFinalAverage as number) -
            (a.officialFinalAverage as number);
          if (scoreDiff !== 0) return scoreDiff;
          return a.studentName.localeCompare(b.studentName, "id");
        })
    : [];

  const eligibleIds = new Set(eligible.map((e) => e.studentId));
  const scoreCounts = new Map<number, number>();
  for (const item of eligible) {
    const score = item.officialFinalAverage as number;
    scoreCounts.set(score, (scoreCounts.get(score) || 0) + 1);
  }

  const rankedEntries: PureRankingEntry[] = [];
  let prevScore: number | null = null;
  let currentRank = 0;

  eligible.forEach((item, index) => {
    const score = item.officialFinalAverage as number;
    if (prevScore === null || score !== prevScore) {
      currentRank = index + 1;
      prevScore = score;
    }
    rankedEntries.push({
      ...item,
      rank: currentRank,
      isTied: (scoreCounts.get(score) || 0) > 1,
      readinessStatus: "ready",
    });
  });

  const unrankedEntries: PureRankingEntry[] = candidates
    .filter((c) => !eligibleIds.has(c.studentId))
    .sort((a, b) => a.studentName.localeCompare(b.studentName, "id"))
    .map((item) => ({
      ...item,
      rank: null,
      isTied: false,
      readinessStatus: officialFinalGradesSupported ? "incomplete" : "unavailable",
    }));

  return [...rankedEntries, ...unrankedEntries];
}

/**
 * Builds the read-only Nilai Kelas (per-subject rombel grade monitor) payload
 * strictly from the unified dataset so metrics stay consistent across all Wali Kelas pages.
 */
export function buildWaliKelasClassGradesView(
  dataset: PureWaliKelasDatasetInput,
  requestedSubjectId?: string | null
):
  | { unauthorizedSubject: false; data: WaliKelasClassGradesPayload }
  | { unauthorizedSubject: true; data: null } {
  const cleanRequestedId =
    requestedSubjectId && requestedSubjectId.trim() !== ""
      ? requestedSubjectId.trim()
      : null;

  let selectedSubject: PureSubjectSummaryRecord | null = null;
  if (cleanRequestedId) {
    selectedSubject =
      dataset.subjects.find((s) => s.subjectId === cleanRequestedId) || null;
    if (!selectedSubject) {
      return { unauthorizedSubject: true, data: null };
    }
  } else {
    selectedSubject = dataset.subjects[0] || null;
  }

  const distribution = {
    A: 0,
    B: 0,
    C: 0,
    D: 0,
    incomplete: 0,
  };

  let progressSum = 0;

  const studentRows: WaliKelasClassGradesStudentRow[] = dataset.students.map(
    (st) => {
      const subjRecord = selectedSubject
        ? st.subjects.find((s) => s.subjectId === selectedSubject.subjectId) ||
          null
        : null;

      const avg = subjRecord ? subjRecord.assessmentAverage : null;
      const progress = subjRecord ? subjRecord.academicProgress : 0;
      progressSum += progress;

      if (avg === null) {
        distribution.incomplete++;
      } else if (avg >= 85) {
        distribution.A++;
      } else if (avg >= 75) {
        distribution.B++;
      } else if (avg >= 60) {
        distribution.C++;
      } else {
        distribution.D++;
      }

      return {
        studentId: st.studentId,
        studentName: st.name,
        nis: st.nis,
        nisn: st.nisn,
        assignmentAverage: subjRecord ? subjRecord.assignmentAverage : null,
        quizAverage: subjRecord ? subjRecord.quizAverage : null,
        average: avg,
        officialFinalGrade: subjRecord ? subjRecord.officialFinalGrade : null,
        academicProgress: progress,
        gradedAssignmentCount: subjRecord
          ? subjRecord.gradedAssignmentCount
          : 0,
        totalAssignmentCount: subjRecord ? subjRecord.totalAssignmentCount : 0,
        gradedQuizCount: subjRecord ? subjRecord.gradedQuizCount : 0,
        totalQuizCount: subjRecord ? subjRecord.totalQuizCount : 0,
        status: subjRecord ? subjRecord.status : "no_assessments",
      };
    }
  );

  const classProgress =
    studentRows.length > 0 ? Math.round(progressSum / studentRows.length) : 0;

  return {
    unauthorizedSubject: false,
    data: {
      homeroomClass: dataset.homeroomClass,
      appliedFilters: {
        academicYear: dataset.appliedFilters.academicYear,
        semester: dataset.appliedFilters.semester,
        subjectId: selectedSubject ? selectedSubject.subjectId : null,
      },
      availableAcademicYears: dataset.availableAcademicYears,
      availableSemesters: dataset.availableSemesters,
      subjectsList: dataset.subjects,
      selectedSubject,
      classInfo: {
        id: dataset.homeroomClass.id,
        name: dataset.homeroomClass.name,
        grade: dataset.homeroomClass.grade,
        academicYear: dataset.homeroomClass.academicYear,
        totalStudents: studentRows.length,
      },
      summary: {
        average: selectedSubject ? selectedSubject.assessmentAverage : null,
        assignmentAverage: selectedSubject
          ? selectedSubject.assignmentAverage
          : null,
        quizAverage: selectedSubject ? selectedSubject.quizAverage : null,
        distribution,
        academicProgress: classProgress,
      },
      students: studentRows,
      gradingPolicy: dataset.gradingPolicy,
    },
  };
}

export function formatIndonesianBirthDate(value?: Date | string | null): string {
  if (!value) return "-";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const year = d.getUTCFullYear();
  return `${day}/${month}/${year}`;
}

export function buildSafeExportFilename(rombelName: string): string {
  const sanitized = rombelName
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^A-Za-z0-9_-]/g, "");
  return `Data_Siswa_${sanitized || "Rombel"}.xlsx`;
}

export const WALI_KELAS_STUDENT_EXPORT_HEADERS = [
  "Nama Lengkap",
  "Jenis Kelamin",
  "Tempat Lahir",
  "Tanggal Lahir",
  "Alamat",
  "NISN",
  "NIS",
] as const;

export function buildStudentExportWorkbook(
  students: Array<{
    name?: string | null;
    gender?: string | null;
    birthPlace?: string | null;
    birthDate?: Date | string | null;
    address?: string | null;
    alamat?: string | null;
    nisn?: string | null;
    nis?: string | null;
  }>
): Buffer {
  const headers = [...WALI_KELAS_STUDENT_EXPORT_HEADERS];
  const dataRows: string[][] = students.map((st) => [
    st.name?.trim() || "-",
    st.gender?.trim() || "-",
    st.birthPlace?.trim() || "-",
    formatIndonesianBirthDate(st.birthDate),
    (st.address || st.alamat || "").trim() || "-",
    st.nisn?.trim() || "-",
    st.nis?.trim() || "-",
  ]);

  const aoa = [headers, ...dataRows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Preserve leading zeros on NISN (col 5) and NIS (col 6)
  for (let r = 1; r <= dataRows.length; r++) {
    for (const c of [5, 6]) {
      const ref = XLSX.utils.encode_cell({ r, c });
      const cell = ws[ref];
      if (cell) {
        cell.t = "s";
        cell.z = "@";
      }
    }
  }

  const minWidths = [24, 16, 18, 16, 28, 15, 14];
  ws["!cols"] = headers.map((header, idx) => {
    let maxLen = header.length;
    for (const row of dataRows) {
      const len = String(row[idx] || "").length;
      if (len > maxLen) maxLen = len;
    }
    return {
      wch: Math.min(Math.max(maxLen + 4, minWidths[idx] ?? 12), 48),
    };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Data Siswa");

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
