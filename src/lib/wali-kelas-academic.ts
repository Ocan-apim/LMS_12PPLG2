import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { resolveSubmissionScoring, roundScore } from "@/lib/quiz-scoring";
import { getActiveStudentIdsForRombel } from "@/lib/rombel-enrollment";
import {
  computeStandardCompetitionRanking,
  buildWaliKelasClassGradesView,
  type WaliKelasClassGradesPayload,
  type WaliKelasClassGradesStudentRow,
} from "@/lib/wali-kelas-pure";
import {
  AcademicAssignment,
  AcademicYear,
  Assignment,
  ClassModel,
  CourseClass,
  Quiz,
  Subject,
  Submission,
  User,
} from "@/models";
import type { HomeroomClassInfo } from "@/lib/wali-kelas";

export type AcademicPeriodOption = {
  academicYear: string;
  semester: "Ganjil" | "Genap";
  label: string;
  isActive: boolean;
};

export type AssessmentGradeItem = {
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

export type StudentSubjectAcademicRecord = {
  subjectId: string;
  subjectName: string;
  subjectCode: string | null;
  teacherName: string;
  academicYear: string;
  courseClassIds: string[];
  assignmentAverage: number | null;
  quizAverage: number | null;
  /**
   * Unweighted mean of all final-graded submission scores (0-100) in this subject,
   * matching Learnix's existing curriculum/recap calculation.
   * Explicitly distinct from officialFinalGrade.
   */
  assessmentAverage: number | null;
  /**
   * Official subject-level final grade record.
   * Currently always null because Learnix does not yet have an official
   * FinalGrade model or weighted final-grade formula. Never fabricated.
   */
  officialFinalGrade: number | null;
  gradedAssignmentCount: number;
  totalAssignmentCount: number;
  gradedQuizCount: number;
  totalQuizCount: number;
  completedAssessmentCount: number;
  academicProgress: number;
  pendingCount: number;
  status: "complete" | "partial" | "no_grades" | "no_assessments";
  assignments: AssessmentGradeItem[];
  quizzes: AssessmentGradeItem[];
};

export type StudentAcademicRecord = {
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
  /**
   * Mean of available subject assessmentAverages (0-100), matching Learnix's
   * existing recap calculation. Null if no graded assessments exist (never 0).
   */
  overallAverage: number | null;
  assignmentAverage: number | null;
  quizAverage: number | null;
  gradedSubjectCount: number;
  totalSubjectCount: number;
  gradedAssessmentCount: number;
  totalAssessmentCount: number;
  pendingAssessmentCount: number;
  completenessStatus: "lengkap" | "sebagian" | "belum_ada_nilai";
  subjects: StudentSubjectAcademicRecord[];
};

export type SubjectSummaryRecord = {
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

export type GradeDistributionBucket = {
  key: "A" | "B" | "C" | "D" | "incomplete";
  label: string;
  range: string;
  count: number;
  percentage: number;
};

export type ClassDashboardSummary = {
  totalStudents: number;
  studentsWithGrades: number;
  studentsWithoutGrades: number;
  totalSubjects: number;
  classAverage: number | null;
  highestResult: {
    studentId: string;
    studentName: string;
    score: number;
  } | null;
  lowestResult: {
    studentId: string;
    studentName: string;
    score: number;
  } | null;
  distribution: GradeDistributionBucket[];
  subjectSummaries: SubjectSummaryRecord[];
  performanceNote: string;
};

export type RankingEntry = {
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

export type RankingData = {
  officialFinalGradesSupported: boolean;
  readinessStatus: "ready" | "partial" | "unavailable";
  readinessReason: string;
  tieConvention: string;
  totalStudents: number;
  rankedStudentCount: number;
  incompleteStudentCount: number;
  totalSubjects: number;
  entries: RankingEntry[];
};

export type WaliKelasAcademicFilters = {
  academicYear?: string | null;
  semester?: string | null;
  subjectId?: string | null;
  studentId?: string | null;
};

export type WaliKelasAcademicDataset = {
  homeroomClass: HomeroomClassInfo;
  appliedFilters: {
    academicYear: string;
    semester: string;
    subjectId: string | null;
    studentId: string | null;
  };
  availableAcademicYears: string[];
  availableSemesters: Array<"Ganjil" | "Genap">;
  availablePeriods: AcademicPeriodOption[];
  activePeriod: AcademicPeriodOption | null;
  subjects: SubjectSummaryRecord[];
  students: StudentAcademicRecord[];
  dashboard: ClassDashboardSummary;
  rankings: RankingData;
  gradingPolicy: {
    officialFinalGradesSupported: boolean;
    sourceDescription: string;
    calculationNote: string;
  };
};

/**
 * Parses Learnix academic year strings such as "2024/2025 - Genap" or "2026/2027".
 */
export function parseAcademicYearLabel(raw?: string | null): {
  yearName: string;
  semester: "Ganjil" | "Genap" | null;
  label: string;
} {
  const trimmed = (raw || "").trim();
  if (!trimmed) {
    return { yearName: "", semester: null, label: "" };
  }
  const match = trimmed.match(/^(.+?)\s*-\s*(Ganjil|Genap)$/i);
  if (match) {
    const yearName = match[1].trim();
    const semRaw = match[2].toLowerCase();
    const semester: "Ganjil" | "Genap" = semRaw === "ganjil" ? "Ganjil" : "Genap";
    return { yearName, semester, label: `${yearName} - ${semester}` };
  }
  return { yearName: trimmed, semester: null, label: trimmed };
}

function matchesPeriodFilter(
  rawAcademicYear: string | null | undefined,
  yearFilter: string,
  semesterFilter: string
): boolean {
  if (yearFilter === "all" && semesterFilter === "all") return true;
  const parsed = parseAcademicYearLabel(rawAcademicYear);
  if (yearFilter !== "all" && parsed.yearName !== yearFilter) {
    return false;
  }
  if (
    semesterFilter !== "all" &&
    parsed.semester !== null &&
    parsed.semester.toLowerCase() !== semesterFilter.toLowerCase()
  ) {
    return false;
  }
  return true;
}

export {
  computeStandardCompetitionRanking,
  buildWaliKelasClassGradesView,
};
export type { WaliKelasClassGradesPayload, WaliKelasClassGradesStudentRow };

function toIso(value?: Date | string | null): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

type LeanRefName = {
  _id?: mongoose.Types.ObjectId | string;
  name?: string;
  code?: string;
};

type LeanAcademicAssignment = {
  _id: mongoose.Types.ObjectId;
  subjectId?: LeanRefName | mongoose.Types.ObjectId | null;
  teacherId?: LeanRefName | null;
  academicYear?: string;
};

type LeanCourseClass = {
  _id: mongoose.Types.ObjectId;
  name?: string;
  subjectId?: LeanRefName | null;
  teacherId?: LeanRefName | null;
  academicYear?: string;
};

type LeanStudentDoc = {
  _id: mongoose.Types.ObjectId;
  name: string;
  nis?: string;
  nisn?: string;
  gender?: string;
  birthPlace?: string;
  birthDate?: Date | string;
  address?: string;
  email?: string;
  phone?: string;
  avatar?: string;
};

type LeanAssignmentDoc = {
  _id: mongoose.Types.ObjectId;
  title?: string;
  type?: "tugas" | "kuis";
  maxScore?: number;
  quizId?: mongoose.Types.ObjectId;
  courseClassId?: mongoose.Types.ObjectId;
  dueDate?: Date | string;
  isArchived?: boolean;
};

type LeanQuizDoc = {
  _id: mongoose.Types.ObjectId;
  title?: string;
  totalPoints?: number;
  maxRawPoints?: number;
  questions?: Array<{ id?: string; type?: string; points?: number }>;
  courseClassId?: mongoose.Types.ObjectId;
  dueDate?: Date | string;
};

type LeanSubmissionDoc = {
  _id: mongoose.Types.ObjectId;
  studentId?: mongoose.Types.ObjectId;
  courseClassId?: mongoose.Types.ObjectId;
  assignmentId?: mongoose.Types.ObjectId;
  quizId?: mongoose.Types.ObjectId;
  status?: string;
  score?: number;
  rawScore?: number;
  maxRawScore?: number;
  normalizedScore?: number;
  provisionalScore?: number;
  gradingStatus?: string;
  attemptStatus?: string;
  quizAnswers?: Array<{
    questionId?: string;
    score?: number;
    isCorrect?: boolean;
    needsManualReview?: boolean;
  }>;
  feedback?: string;
  submittedAt?: Date | string;
  gradedAt?: Date | string;
  createdAt?: Date | string;
};

/**
 * Shared read-only academic data loader for all Wali Kelas pages and future Rapor.
 * Strictly scopes ALL queries to the authenticated Guru's assigned `homeroomClass.id`
 * resolved from the database — never trusts client-supplied class IDs.
 */
export async function getWaliKelasAcademicDataset(
  homeroomClass: HomeroomClassInfo,
  filters: WaliKelasAcademicFilters = {}
): Promise<WaliKelasAcademicDataset> {
  await connectDB();

  const rombelObjectId = new mongoose.Types.ObjectId(homeroomClass.id);

  // 1. Load rombel doc, academic years, and all rombel-scoped subjects/course classes
  const [rombelDoc, academicYearDocs, allAcadAssignments, allCourseClasses] =
    await Promise.all([
      ClassModel.findById(rombelObjectId).select("name grade academicYear studentIds").lean() as unknown as Promise<{
        _id: mongoose.Types.ObjectId;
        name: string;
        grade: string;
        academicYear: string;
        studentIds?: mongoose.Types.ObjectId[];
      } | null>,
      AcademicYear.find({})
        .sort({ isActive: -1, name: -1, semester: 1 })
        .select("name semester isActive")
        .lean() as unknown as Promise<
        Array<{ name: string; semester: "Ganjil" | "Genap"; isActive: boolean }>
      >,
      AcademicAssignment.find({ classId: rombelObjectId, isActive: true })
        .populate("subjectId", "name code")
        .populate("teacherId", "name")
        .lean() as unknown as Promise<LeanAcademicAssignment[]>,
      CourseClass.find({
        $or: [
          { classRombelId: rombelObjectId },
          { assignedRombelIds: rombelObjectId },
        ],
        isActive: true,
        isArchived: { $ne: true },
      })
        .populate("subjectId", "name code")
        .populate("teacherId", "name")
        .lean() as unknown as Promise<LeanCourseClass[]>,
    ]);

  // 2. Build available periods & academic year options
  const periodMap = new Map<string, AcademicPeriodOption>();
  let activePeriod: AcademicPeriodOption | null = null;

  for (const ay of academicYearDocs) {
    const label = `${ay.name} - ${ay.semester}`;
    const option: AcademicPeriodOption = {
      academicYear: ay.name,
      semester: ay.semester,
      label,
      isActive: Boolean(ay.isActive),
    };
    periodMap.set(label, option);
    if (ay.isActive && !activePeriod) {
      activePeriod = option;
    }
  }

  const addRawPeriod = (raw?: string | null) => {
    const parsed = parseAcademicYearLabel(raw);
    if (!parsed.yearName) return;
    if (parsed.semester) {
      const label = `${parsed.yearName} - ${parsed.semester}`;
      if (!periodMap.has(label)) {
        periodMap.set(label, {
          academicYear: parsed.yearName,
          semester: parsed.semester,
          label,
          isActive: false,
        });
      }
    }
  };

  addRawPeriod(rombelDoc?.academicYear || homeroomClass.academicYear);
  allAcadAssignments.forEach((a) => addRawPeriod(a.academicYear));
  allCourseClasses.forEach((cc) => addRawPeriod(cc.academicYear));

  const availablePeriods = Array.from(periodMap.values()).sort((a, b) => {
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    const yearCmp = b.academicYear.localeCompare(a.academicYear);
    if (yearCmp !== 0) return yearCmp;
    return a.semester.localeCompare(b.semester);
  });

  const yearSet = new Set<string>();
  for (const p of availablePeriods) yearSet.add(p.academicYear);
  const rombelParsedYear = parseAcademicYearLabel(
    rombelDoc?.academicYear || homeroomClass.academicYear
  );
  if (rombelParsedYear.yearName) yearSet.add(rombelParsedYear.yearName);
  const availableAcademicYears = Array.from(yearSet).sort((a, b) =>
    b.localeCompare(a)
  );
  const availableSemesters: Array<"Ganjil" | "Genap"> = ["Ganjil", "Genap"];

  // Default to active AcademicYear if available, else rombel's academic year, else "all"
  const defaultYear =
    activePeriod?.academicYear || rombelParsedYear.yearName || "all";
  const defaultSemester =
    activePeriod?.semester || rombelParsedYear.semester || "all";

  const appliedYear =
    filters.academicYear && filters.academicYear.trim() !== ""
      ? filters.academicYear.trim()
      : defaultYear;
  const appliedSemester =
    filters.semester && filters.semester.trim() !== ""
      ? filters.semester.trim()
      : defaultSemester;
  const appliedSubjectId =
    filters.subjectId &&
    filters.subjectId !== "all" &&
    mongoose.Types.ObjectId.isValid(filters.subjectId)
      ? filters.subjectId
      : null;
  const appliedStudentId =
    filters.studentId &&
    filters.studentId !== "all" &&
    mongoose.Types.ObjectId.isValid(filters.studentId)
      ? filters.studentId
      : null;

  // 3. Load strictly enrolled active students in this rombel
  const activeStudentIds = await getActiveStudentIdsForRombel(rombelObjectId);

  const enrolledStudentsRaw = (activeStudentIds.length > 0
    ? await User.find({
        _id: { $in: activeStudentIds },
        role: "siswa",
        isActive: true,
      })
        .select(
          "_id name nis nisn gender birthPlace birthDate address email phone avatar"
        )
        .sort({ name: 1 })
        .lean()
    : []) as unknown as LeanStudentDoc[];

  const enrolledStudentIds = enrolledStudentsRaw.map((s) => s._id);
  const enrolledStudentIdSet = new Set(enrolledStudentsRaw.map((s) => String(s._id)));

  // 4. Filter AcademicAssignments and CourseClasses by selected period
  const filteredAcadAssignments = allAcadAssignments.filter((a) =>
    matchesPeriodFilter(a.academicYear, appliedYear, appliedSemester)
  );
  const filteredCourseClasses = allCourseClasses.filter((cc) =>
    matchesPeriodFilter(cc.academicYear, appliedYear, appliedSemester)
  );

  // Build unified subject map for this rombel (ALL subjects taught in this rombel,
  // regardless of which teacher teaches them)
  type SubjectBucket = {
    subjectId: string;
    subjectName: string;
    subjectCode: string | null;
    teacherNames: Set<string>;
    academicYears: Set<string>;
    courseClassIds: Set<string>;
  };

  const subjectBucketMap = new Map<string, SubjectBucket>();

  const ensureSubjectBucket = (
    subjectId: string,
    subjectName: string,
    subjectCode: string | null
  ): SubjectBucket => {
    let bucket = subjectBucketMap.get(subjectId);
    if (!bucket) {
      bucket = {
        subjectId,
        subjectName,
        subjectCode,
        teacherNames: new Set<string>(),
        academicYears: new Set<string>(),
        courseClassIds: new Set<string>(),
      };
      subjectBucketMap.set(subjectId, bucket);
    }
    return bucket;
  };

  for (const aa of filteredAcadAssignments) {
    if (!aa.subjectId) continue;
    const subjObj =
      typeof aa.subjectId === "object" && "name" in aa.subjectId
        ? aa.subjectId
        : null;
    const sid = String(subjObj?._id || aa.subjectId);
    const sName = subjObj?.name || "Mata Pelajaran";
    const sCode = subjObj?.code || null;
    const bucket = ensureSubjectBucket(sid, sName, sCode);
    if (aa.teacherId?.name) bucket.teacherNames.add(aa.teacherId.name);
    if (aa.academicYear) bucket.academicYears.add(aa.academicYear);
  }

  const courseClassToSubjectId = new Map<string, string>();
  for (const cc of filteredCourseClasses) {
    const ccId = String(cc._id);
    const sid = cc.subjectId?._id
      ? String(cc.subjectId._id)
      : `course:${ccId}`;
    const sName = cc.subjectId?.name || cc.name || "Mata Pelajaran";
    const sCode = cc.subjectId?.code || null;
    const bucket = ensureSubjectBucket(sid, sName, sCode);
    if (cc.teacherId?.name) bucket.teacherNames.add(cc.teacherId.name);
    if (cc.academicYear) bucket.academicYears.add(cc.academicYear);
    bucket.courseClassIds.add(ccId);
    courseClassToSubjectId.set(ccId, sid);
  }

  // Ensure any CourseClass with missing subjectId info still resolves if possible
  const missingSubjectIds = Array.from(subjectBucketMap.keys()).filter((k) =>
    mongoose.Types.ObjectId.isValid(k)
  );
  if (missingSubjectIds.length > 0) {
    const dbSubjects = (await Subject.find({ _id: { $in: missingSubjectIds } })
      .select("_id name code")
      .lean()) as unknown as Array<{
      _id: mongoose.Types.ObjectId;
      name: string;
      code?: string;
    }>;
    for (const s of dbSubjects) {
      const bucket = subjectBucketMap.get(String(s._id));
      if (bucket) {
        bucket.subjectName = s.name;
        bucket.subjectCode = s.code || bucket.subjectCode;
      }
    }
  }

  const sortedSubjectBuckets = Array.from(subjectBucketMap.values()).sort((a, b) =>
    a.subjectName.localeCompare(b.subjectName, "id")
  );

  // 5. Load published Assignments, Quizzes, and Submissions for the filtered CourseClasses
  const matchingCourseClassObjectIds = filteredCourseClasses.map((cc) => cc._id);

  let assignmentsRaw: LeanAssignmentDoc[] = [];
  let quizzesRaw: LeanQuizDoc[] = [];
  let submissionsRaw: LeanSubmissionDoc[] = [];

  if (matchingCourseClassObjectIds.length > 0 && enrolledStudentIds.length > 0) {
    [assignmentsRaw, quizzesRaw] = await Promise.all([
      Assignment.find({
        courseClassId: { $in: matchingCourseClassObjectIds },
        isPublished: true,
        isArchived: { $ne: true },
      })
        .select("_id title type maxScore quizId courseClassId dueDate createdAt")
        .sort({ createdAt: 1 })
        .lean() as unknown as Promise<LeanAssignmentDoc[]>,
      Quiz.find({
        courseClassId: { $in: matchingCourseClassObjectIds },
        isPublished: true,
      })
        .select(
          "_id title totalPoints maxRawPoints questions courseClassId dueDate createdAt"
        )
        .sort({ createdAt: 1 })
        .lean() as unknown as Promise<LeanQuizDoc[]>,
    ]);

    const assignmentIds = assignmentsRaw.map((a) => a._id);
    const quizIds = quizzesRaw.map((q) => q._id);

    submissionsRaw = (await Submission.find({
      studentId: { $in: enrolledStudentIds },
      $or: [
        { courseClassId: { $in: matchingCourseClassObjectIds } },
        ...(assignmentIds.length > 0
          ? [{ assignmentId: { $in: assignmentIds } }]
          : []),
        ...(quizIds.length > 0 ? [{ quizId: { $in: quizIds } }] : []),
      ],
    })
      .select(
        "studentId courseClassId assignmentId quizId status score rawScore maxRawScore normalizedScore provisionalScore gradingStatus attemptStatus quizAnswers feedback submittedAt gradedAt createdAt"
      )
      .sort({ createdAt: 1, updatedAt: 1 })
      .lean()) as unknown as LeanSubmissionDoc[];
  }

  const assignMap = new Map<string, LeanAssignmentDoc>(
    assignmentsRaw.map((a) => [String(a._id), a])
  );
  const quizMap = new Map<string, LeanQuizDoc>(
    quizzesRaw.map((q) => [String(q._id), q])
  );

  // Avoid double-counting a Quiz that is already linked from an Assignment.quizId
  const linkedQuizIds = new Set<string>();
  for (const a of assignmentsRaw) {
    if (a.quizId) linkedQuizIds.add(String(a.quizId));
  }

  // Group assessments by subjectId
  type SubjectAssessmentDef = {
    key: string;
    id: string;
    title: string;
    kind: "tugas" | "kuis";
    assignmentDoc: LeanAssignmentDoc | null;
    quizDoc: LeanQuizDoc | null;
    dueDate: string | null;
  };

  const subjectAssessmentsMap = new Map<string, SubjectAssessmentDef[]>();
  const pushAssessment = (subjectId: string, def: SubjectAssessmentDef) => {
    const list = subjectAssessmentsMap.get(subjectId) || [];
    list.push(def);
    subjectAssessmentsMap.set(subjectId, list);
  };

  for (const a of assignmentsRaw) {
    const ccId = String(a.courseClassId || "");
    const subjectId = courseClassToSubjectId.get(ccId);
    if (!subjectId) continue;
    const isQuiz = a.type === "kuis" || Boolean(a.quizId);
    const qDoc = a.quizId ? quizMap.get(String(a.quizId)) || null : null;
    pushAssessment(subjectId, {
      key: `assign:${String(a._id)}`,
      id: String(a._id),
      title: a.title || (isQuiz ? "Kuis" : "Tugas"),
      kind: isQuiz ? "kuis" : "tugas",
      assignmentDoc: a,
      quizDoc: qDoc,
      dueDate: toIso(a.dueDate),
    });
  }

  for (const q of quizzesRaw) {
    const qId = String(q._id);
    if (linkedQuizIds.has(qId)) continue;
    const ccId = String(q.courseClassId || "");
    const subjectId = courseClassToSubjectId.get(ccId);
    if (!subjectId) continue;
    pushAssessment(subjectId, {
      key: `quiz:${qId}`,
      id: qId,
      title: q.title || "Kuis",
      kind: "kuis",
      assignmentDoc: null,
      quizDoc: q,
      dueDate: toIso(q.dueDate),
    });
  }

  // Index submissions by `${studentId}|assign:${assignmentId}` and `${studentId}|quiz:${quizId}`
  const subByAssignKey = new Map<string, LeanSubmissionDoc>();
  const subByQuizKey = new Map<string, LeanSubmissionDoc>();

  const isSubmissionNonDraft = (sub: LeanSubmissionDoc) =>
    sub.status !== "assigned" && sub.attemptStatus !== "in_progress";

  for (const sub of submissionsRaw) {
    const studentId = String(sub.studentId || "");
    if (!enrolledStudentIdSet.has(studentId)) continue;
    if (sub.assignmentId) {
      const aDoc = assignMap.get(String(sub.assignmentId));
      if (aDoc?.isArchived) continue;
      const key = `${studentId}|assign:${String(sub.assignmentId)}`;
      const existing = subByAssignKey.get(key);
      if (!existing || !isSubmissionNonDraft(existing) || isSubmissionNonDraft(sub)) {
        subByAssignKey.set(key, sub);
      }
    }
    if (sub.quizId) {
      const key = `${studentId}|quiz:${String(sub.quizId)}`;
      const existing = subByQuizKey.get(key);
      if (!existing || !isSubmissionNonDraft(existing) || isSubmissionNonDraft(sub)) {
        subByQuizKey.set(key, sub);
      }
    }
  }

  // 6. Compute per-student, per-subject academic records
  const studentRecords: StudentAcademicRecord[] = enrolledStudentsRaw.map((student) => {
    const studentId = String(student._id);
    const subjectRecords: StudentSubjectAcademicRecord[] = [];

    const allAssignScoresForStudent: number[] = [];
    const allQuizScoresForStudent: number[] = [];
    const subjectAveragesForStudent: number[] = [];
    let gradedAssessmentCount = 0;
    let totalAssessmentCount = 0;
    let pendingAssessmentCount = 0;

    for (const bucket of sortedSubjectBuckets) {
      const assessmentDefs = subjectAssessmentsMap.get(bucket.subjectId) || [];
      const assignmentsList: AssessmentGradeItem[] = [];
      const quizzesList: AssessmentGradeItem[] = [];
      const gradedAssignScores: number[] = [];
      const gradedQuizScores: number[] = [];
      const allGradedScoresInSubject: number[] = [];
      let subjectPendingCount = 0;

      for (const def of assessmentDefs) {
        let sub: LeanSubmissionDoc | undefined;
        if (def.assignmentDoc) {
          sub = subByAssignKey.get(`${studentId}|assign:${def.id}`);
          if (!sub && def.quizDoc) {
            sub = subByQuizKey.get(`${studentId}|quiz:${String(def.quizDoc._id)}`);
          }
        } else if (def.quizDoc) {
          sub = subByQuizKey.get(`${studentId}|quiz:${def.id}`);
        }

        let item: AssessmentGradeItem;
        if (!sub) {
          item = {
            id: def.id,
            title: def.title,
            kind: def.kind,
            score: null,
            rawScore: null,
            maxRawScore: null,
            status: "missing",
            submittedAt: null,
            gradedAt: null,
            dueDate: def.dueDate,
            feedback: null,
          };
        } else {
          const resolved = resolveSubmissionScoring(
            sub,
            def.quizDoc,
            def.assignmentDoc
          );
          if (resolved.isFinalGraded && resolved.normalizedScore !== null) {
            item = {
              id: def.id,
              title: def.title,
              kind: def.kind,
              score: resolved.normalizedScore,
              rawScore: resolved.rawScore,
              maxRawScore: resolved.maxRawScore,
              status: "graded",
              submittedAt: toIso(sub.submittedAt),
              gradedAt: toIso(sub.gradedAt || sub.submittedAt),
              dueDate: def.dueDate,
              feedback: sub.feedback || null,
            };
            allGradedScoresInSubject.push(resolved.normalizedScore);
            if (def.kind === "kuis") {
              gradedQuizScores.push(resolved.normalizedScore);
              allQuizScoresForStudent.push(resolved.normalizedScore);
            } else {
              gradedAssignScores.push(resolved.normalizedScore);
              allAssignScoresForStudent.push(resolved.normalizedScore);
            }
          } else if (resolved.gradingStatus === "pending_manual") {
            subjectPendingCount++;
            item = {
              id: def.id,
              title: def.title,
              kind: def.kind,
              score: null,
              rawScore: resolved.rawScore,
              maxRawScore: resolved.maxRawScore,
              status: "pending_manual",
              submittedAt: toIso(sub.submittedAt),
              gradedAt: null,
              dueDate: def.dueDate,
              feedback: sub.feedback || null,
            };
          } else if (
            sub.status === "assigned" ||
            sub.attemptStatus === "in_progress"
          ) {
            item = {
              id: def.id,
              title: def.title,
              kind: def.kind,
              score: null,
              rawScore: null,
              maxRawScore: null,
              status: "missing",
              submittedAt: null,
              gradedAt: null,
              dueDate: def.dueDate,
              feedback: null,
            };
          } else {
            subjectPendingCount++;
            item = {
              id: def.id,
              title: def.title,
              kind: def.kind,
              score: null,
              rawScore: null,
              maxRawScore: null,
              status: "submitted",
              submittedAt: toIso(sub.submittedAt),
              gradedAt: null,
              dueDate: def.dueDate,
              feedback: sub.feedback || null,
            };
          }
        }

        if (def.kind === "kuis") {
          quizzesList.push(item);
        } else {
          assignmentsList.push(item);
        }
      }

      const totalSubjAssessments = assignmentsList.length + quizzesList.length;
      const gradedSubjAssessments =
        gradedAssignScores.length + gradedQuizScores.length;
      const completedSubjAssessments = [...assignmentsList, ...quizzesList].filter(
        (it) => it.status !== "missing"
      ).length;
      const subjectAcademicProgress =
        totalSubjAssessments > 0
          ? Math.min(
              100,
              Math.round((completedSubjAssessments / totalSubjAssessments) * 100)
            )
          : 0;

      totalAssessmentCount += totalSubjAssessments;
      gradedAssessmentCount += gradedSubjAssessments;
      pendingAssessmentCount += subjectPendingCount;

      const assignmentAverage =
        gradedAssignScores.length > 0
          ? roundScore(
              gradedAssignScores.reduce((acc, v) => acc + v, 0) /
                gradedAssignScores.length
            )
          : null;
      const quizAverage =
        gradedQuizScores.length > 0
          ? roundScore(
              gradedQuizScores.reduce((acc, v) => acc + v, 0) /
                gradedQuizScores.length
            )
          : null;
      const assessmentAverage =
        allGradedScoresInSubject.length > 0
          ? roundScore(
              allGradedScoresInSubject.reduce((acc, v) => acc + v, 0) /
                allGradedScoresInSubject.length
            )
          : null;

      if (assessmentAverage !== null) {
        subjectAveragesForStudent.push(assessmentAverage);
      }

      let status: StudentSubjectAcademicRecord["status"] = "no_assessments";
      if (totalSubjAssessments === 0) {
        status = "no_assessments";
      } else if (gradedSubjAssessments === 0) {
        status = "no_grades";
      } else if (gradedSubjAssessments === totalSubjAssessments) {
        status = "complete";
      } else {
        status = "partial";
      }

      subjectRecords.push({
        subjectId: bucket.subjectId,
        subjectName: bucket.subjectName,
        subjectCode: bucket.subjectCode,
        teacherName:
          bucket.teacherNames.size > 0
            ? Array.from(bucket.teacherNames).join(", ")
            : "Belum ditugaskan",
        academicYear:
          bucket.academicYears.size > 0
            ? Array.from(bucket.academicYears).join(", ")
            : rombelDoc?.academicYear || homeroomClass.academicYear,
        courseClassIds: Array.from(bucket.courseClassIds),
        assignmentAverage,
        quizAverage,
        assessmentAverage,
        officialFinalGrade: null,
        gradedAssignmentCount: gradedAssignScores.length,
        totalAssignmentCount: assignmentsList.length,
        gradedQuizCount: gradedQuizScores.length,
        totalQuizCount: quizzesList.length,
        completedAssessmentCount: completedSubjAssessments,
        academicProgress: subjectAcademicProgress,
        pendingCount: subjectPendingCount,
        status,
        assignments: assignmentsList,
        quizzes: quizzesList,
      });
    }

    const overallAverage =
      subjectAveragesForStudent.length > 0
        ? roundScore(
            subjectAveragesForStudent.reduce((acc, v) => acc + v, 0) /
              subjectAveragesForStudent.length
          )
        : null;

    const studentAssignAverage =
      allAssignScoresForStudent.length > 0
        ? roundScore(
            allAssignScoresForStudent.reduce((acc, v) => acc + v, 0) /
              allAssignScoresForStudent.length
          )
        : null;

    const studentQuizAverage =
      allQuizScoresForStudent.length > 0
        ? roundScore(
            allQuizScoresForStudent.reduce((acc, v) => acc + v, 0) /
              allQuizScoresForStudent.length
          )
        : null;

    const gradedSubjectCount = subjectAveragesForStudent.length;
    const totalSubjectCount = subjectRecords.length;

    let completenessStatus: StudentAcademicRecord["completenessStatus"] =
      "belum_ada_nilai";
    if (totalSubjectCount > 0 && gradedSubjectCount === totalSubjectCount) {
      completenessStatus = "lengkap";
    } else if (gradedSubjectCount > 0) {
      completenessStatus = "sebagian";
    }

    return {
      studentId,
      name: student.name,
      nis: student.nis || null,
      nisn: student.nisn || null,
      gender: student.gender || null,
      birthPlace: student.birthPlace || null,
      birthDate: toIso(student.birthDate),
      address: student.address || null,
      email: student.email || null,
      phone: student.phone || null,
      avatar: student.avatar || null,
      overallAverage,
      assignmentAverage: studentAssignAverage,
      quizAverage: studentQuizAverage,
      gradedSubjectCount,
      totalSubjectCount,
      gradedAssessmentCount,
      totalAssessmentCount,
      pendingAssessmentCount,
      completenessStatus,
      subjects: subjectRecords,
    };
  });

  // 7. Build per-subject class summaries
  const subjectSummaries: SubjectSummaryRecord[] = sortedSubjectBuckets.map(
    (bucket) => {
      const assignVals: number[] = [];
      const quizVals: number[] = [];
      const overallVals: number[] = [];

      let totalAssignmentCount = 0;
      let totalQuizCount = 0;

      for (const st of studentRecords) {
        const sr = st.subjects.find((s) => s.subjectId === bucket.subjectId);
        if (!sr) continue;
        totalAssignmentCount = Math.max(
          totalAssignmentCount,
          sr.totalAssignmentCount
        );
        totalQuizCount = Math.max(totalQuizCount, sr.totalQuizCount);
        if (sr.assignmentAverage !== null) assignVals.push(sr.assignmentAverage);
        if (sr.quizAverage !== null) quizVals.push(sr.quizAverage);
        if (sr.assessmentAverage !== null) overallVals.push(sr.assessmentAverage);
      }

      return {
        subjectId: bucket.subjectId,
        subjectName: bucket.subjectName,
        subjectCode: bucket.subjectCode,
        teacherName:
          bucket.teacherNames.size > 0
            ? Array.from(bucket.teacherNames).join(", ")
            : "Belum ditugaskan",
        academicYear:
          bucket.academicYears.size > 0
            ? Array.from(bucket.academicYears).join(", ")
            : rombelDoc?.academicYear || homeroomClass.academicYear,
        assignmentAverage:
          assignVals.length > 0
            ? roundScore(
                assignVals.reduce((acc, v) => acc + v, 0) / assignVals.length
              )
            : null,
        quizAverage:
          quizVals.length > 0
            ? roundScore(
                quizVals.reduce((acc, v) => acc + v, 0) / quizVals.length
              )
            : null,
        assessmentAverage:
          overallVals.length > 0
            ? roundScore(
                overallVals.reduce((acc, v) => acc + v, 0) / overallVals.length
              )
            : null,
        gradedStudentCount: overallVals.length,
        totalStudentCount: studentRecords.length,
        totalAssignmentCount,
        totalQuizCount,
        hasOfficialFinalGrades: false,
      };
    }
  );

  // 8. Build Dashboard Summary from the exact same studentRecords
  const gradedStudents = studentRecords.filter((s) => s.overallAverage !== null);
  const studentsWithGrades = gradedStudents.length;
  const studentsWithoutGrades = studentRecords.length - studentsWithGrades;

  const classAverage =
    studentsWithGrades > 0
      ? roundScore(
          gradedStudents.reduce(
            (acc, s) => acc + (s.overallAverage as number),
            0
          ) / studentsWithGrades
        )
      : null;

  let highestResult: ClassDashboardSummary["highestResult"] = null;
  let lowestResult: ClassDashboardSummary["lowestResult"] = null;

  for (const st of gradedStudents) {
    const score = st.overallAverage as number;
    if (!highestResult || score > highestResult.score) {
      highestResult = { studentId: st.studentId, studentName: st.name, score };
    }
    if (!lowestResult || score < lowestResult.score) {
      lowestResult = { studentId: st.studentId, studentName: st.name, score };
    }
  }

  let countA = 0;
  let countB = 0;
  let countC = 0;
  let countD = 0;
  for (const st of gradedStudents) {
    const score = st.overallAverage as number;
    if (score >= 85) countA++;
    else if (score >= 75) countB++;
    else if (score >= 60) countC++;
    else countD++;
  }

  const totalForPct = studentRecords.length || 1;
  const distribution: GradeDistributionBucket[] = [
    {
      key: "A",
      label: "Sangat Baik (A)",
      range: "85 – 100",
      count: countA,
      percentage: Math.round((countA / totalForPct) * 100),
    },
    {
      key: "B",
      label: "Baik (B)",
      range: "75 – 84,99",
      count: countB,
      percentage: Math.round((countB / totalForPct) * 100),
    },
    {
      key: "C",
      label: "Cukup (C)",
      range: "60 – 74,99",
      count: countC,
      percentage: Math.round((countC / totalForPct) * 100),
    },
    {
      key: "D",
      label: "Perlu Bimbingan (D)",
      range: "< 60",
      count: countD,
      percentage: Math.round((countD / totalForPct) * 100),
    },
    {
      key: "incomplete",
      label: "Belum Ada Nilai",
      range: "Belum dinilai",
      count: studentsWithoutGrades,
      percentage: Math.round((studentsWithoutGrades / totalForPct) * 100),
    },
  ];

  let performanceNote = "Belum terdapat nilai penilaian yang tervalidasi pada periode ini.";
  if (classAverage !== null) {
    if (classAverage >= 85) {
      performanceNote = `Capaian akademik rombel ${homeroomClass.name} berada pada kategori sangat baik (${classAverage}) dari ${studentsWithGrades} dari ${studentRecords.length} siswa yang memiliki nilai.`;
    } else if (classAverage >= 75) {
      performanceNote = `Capaian akademik rombel ${homeroomClass.name} berada pada kategori baik (${classAverage}) dari ${studentsWithGrades} dari ${studentRecords.length} siswa yang memiliki nilai.`;
    } else if (classAverage >= 60) {
      performanceNote = `Capaian akademik rombel ${homeroomClass.name} berada pada kategori cukup (${classAverage}) dan masih memerlukan penguatan pada beberapa mata pelajaran.`;
    } else {
      performanceNote = `Capaian akademik rombel ${homeroomClass.name} (${classAverage}) memerlukan perhatian dan pendampingan belajar lebih lanjut.`;
    }
  }

  const dashboard: ClassDashboardSummary = {
    totalStudents: studentRecords.length,
    studentsWithGrades,
    studentsWithoutGrades,
    totalSubjects: subjectSummaries.length,
    classAverage,
    highestResult,
    lowestResult,
    distribution,
    subjectSummaries,
    performanceNote,
  };

  // 9. Build Rankings (never fabricating official final grades)
  const officialFinalGradesSupported = false;
  const rankingEntries = computeStandardCompetitionRanking(
    studentRecords.map((st) => {
      const missingSubjects = st.subjects
        .filter((s) => s.officialFinalGrade === null)
        .map((s) => s.subjectName);
      return {
        studentId: st.studentId,
        studentName: st.name,
        nis: st.nis,
        nisn: st.nisn,
        officialFinalAverage: null,
        officialSubjectsCompleted: 0,
        totalSubjects: st.totalSubjectCount,
        assessmentAverageReference: st.overallAverage,
        gradedAssessmentSubjects: st.gradedSubjectCount,
        missingSubjects,
      };
    }),
    officialFinalGradesSupported
  );

  const rankings: RankingData = {
    officialFinalGradesSupported,
    readinessStatus: "unavailable",
    readinessReason:
      "Learnix saat ini menyimpan nilai per penilaian (tugas dan kuis), tetapi belum memiliki catatan Nilai Akhir resmi per mata pelajaran dari guru pengampu. Peringkat kelas tidak dibuat secara sepihak dari bobot buatan agar hasil tetap akurat dan adil.",
    tieConvention:
      "Standard Competition Ranking (1, 1, 3): siswa dengan rata-rata nilai akhir identik memperoleh peringkat yang sama, dan peringkat berikutnya melompat sesuai jumlah siswa yang seri.",
    totalStudents: studentRecords.length,
    rankedStudentCount: rankingEntries.filter((e) => e.rank !== null).length,
    incompleteStudentCount: rankingEntries.filter((e) => e.rank === null).length,
    totalSubjects: subjectSummaries.length,
    entries: rankingEntries,
  };

  // 10. Apply optional subjectId / studentId view filters for Nilai Akademik
  const filteredStudents = studentRecords
    .filter((st) => !appliedStudentId || st.studentId === appliedStudentId)
    .map((st) => {
      if (!appliedSubjectId) return st;
      return {
        ...st,
        subjects: st.subjects.filter((s) => s.subjectId === appliedSubjectId),
      };
    });

  return {
    homeroomClass: {
      ...homeroomClass,
      studentCount: studentRecords.length,
    },
    appliedFilters: {
      academicYear: appliedYear,
      semester: appliedSemester,
      subjectId: appliedSubjectId,
      studentId: appliedStudentId,
    },
    availableAcademicYears,
    availableSemesters,
    availablePeriods,
    activePeriod,
    subjects: subjectSummaries,
    students: filteredStudents,
    dashboard,
    rankings,
    gradingPolicy: {
      officialFinalGradesSupported: false,
      sourceDescription:
        "Nilai berasal dari pengumpulan Tugas dan Kuis yang telah berstatus dinilai (skala ternormalisasi 0–100) di seluruh mata pelajaran rombel.",
      calculationNote:
        "Rata-rata tugas dan rata-rata kuis ditampilkan terpisah. Siswa yang belum memiliki nilai ditandai secara eksplisit dan tidak dihitung sebagai nilai 0.",
    },
  };
}
