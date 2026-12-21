/* eslint-disable @typescript-eslint/no-explicit-any */
import { resolveSubmissionScoring, type QuizGradingStatus } from "./quiz-scoring";

export const COMPLETED_SUBMISSION_STATUSES = [
  "turned_in",
  "late",
  "graded",
] as const;

export interface DashboardRecentSubmission {
  _id: string;
  submissionType: "kuis" | "tugas";
  isQuiz: boolean;
  title: string;
  studentId: { _id: string; name: string; nisn?: string } | null;
  assignmentId: {
    _id: string;
    title: string;
    courseClassId?: string | null;
  } | null;
  quizId: {
    _id: string;
    title: string;
    courseClassId?: string | null;
  } | null;
  courseClassId: string | null;
  courseClassName: string;
  rombelName: string | null;
  status: "turned_in" | "late" | "graded" | "assigned";
  gradingStatus: QuizGradingStatus;
  isPendingManual: boolean;
  isFinalGraded: boolean;
  hasEssayQuestions: boolean;
  gradingStatusLabel: string;
  score: number | null;
  submittedAt: string | Date;
  gradedAt: string | Date | null;
  targetId: string | null;
  gradingUrl: string | null;
}

/**
 * Builds the MongoDB filter for completed/submitted submissions belonging to a
 * Guru's owned assignments and quizzes.
 *
 * Guarantees:
 * - Includes both Assignment and standalone/wrapped Quiz submissions.
 * - Does NOT require a published final score or completed grading status.
 * - Excludes unsubmitted drafts / in-progress quiz attempts (`status: "assigned"`
 *   or `attemptStatus: "in_progress"`).
 */
export function buildGuruCompletedSubmissionQuery(params: {
  assignmentIds: unknown[];
  quizIds: unknown[];
}): Record<string, unknown> | null {
  const orConds: Record<string, unknown>[] = [];

  if (params.assignmentIds.length > 0) {
    orConds.push({ assignmentId: { $in: params.assignmentIds } });
  }

  if (params.quizIds.length > 0) {
    orConds.push({ quizId: { $in: params.quizIds } });
    // Backward compatibility: standalone quiz submissions store quiz._id in assignmentId too
    orConds.push({ assignmentId: { $in: params.quizIds } });
  }

  if (orConds.length === 0) {
    return null;
  }

  return {
    $or: orConds,
    status: { $in: [...COMPLETED_SUBMISSION_STATUSES] },
    attemptStatus: { $ne: "in_progress" },
  };
}

/**
 * Builds the MongoDB filter for submissions whose final grading is completed.
 * Submissions awaiting manual essay grading (`gradingStatus: "pending_manual"`)
 * are never counted as graded.
 */
export function buildGuruGradedSubmissionQuery(
  completedBaseQuery: Record<string, unknown>
): Record<string, unknown> {
  return {
    ...completedBaseQuery,
    status: "graded",
    gradingStatus: { $ne: "pending_manual" },
  };
}

export function buildGradingDeepLink(params: {
  targetId: string | null;
  studentId?: string | null;
  submissionId?: string | null;
}): string | null {
  if (!params.targetId) return null;

  const qs = new URLSearchParams();
  if (params.studentId) qs.set("studentId", params.studentId);
  if (params.submissionId) qs.set("submissionId", params.submissionId);

  const query = qs.toString();
  return `/guru/assignments/${params.targetId}/submissions${query ? `?${query}` : ""}`;
}

/**
 * Formats a raw Submission document (assignment or quiz) for the Guru
 * dashboard's "Pengiriman Terbaru" table.
 */
export function formatDashboardRecentSubmission(params: {
  submission: Record<string, any>;
  assignmentDoc?: Record<string, any> | null;
  quizDoc?: Record<string, any> | null;
  courseClassDoc?: Record<string, any> | null;
}): DashboardRecentSubmission {
  const { submission: sub, assignmentDoc, quizDoc, courseClassDoc } = params;

  const resolved = resolveSubmissionScoring(sub, quizDoc, assignmentDoc);

  const isQuiz = Boolean(
    quizDoc ||
      assignmentDoc?.type === "kuis" ||
      sub.quizId ||
      resolved.isQuiz
  );

  const hasEssayQuestions = Boolean(
    quizDoc &&
      Array.isArray(quizDoc.questions) &&
      quizDoc.questions.some((q: any) => q?.type === "essay")
  );

  const isPendingManual =
    resolved.isPendingManual ||
    sub.gradingStatus === "pending_manual" ||
    (isQuiz && hasEssayQuestions && sub.status !== "graded");

  const isFinalGraded = !isPendingManual && sub.status === "graded";

  const finalScore = isFinalGraded
    ? (resolved.normalizedScore ??
      (typeof sub.score === "number" && Number.isFinite(sub.score)
        ? sub.score
        : null))
    : null;

  const effectiveGradingStatus: QuizGradingStatus = isPendingManual
    ? "pending_manual"
    : isFinalGraded
      ? "completed"
      : resolved.gradingStatus;

  const gradingStatusLabel = isPendingManual
    ? "Menunggu Penilaian Essay"
    : isFinalGraded
      ? finalScore !== null
        ? `Dinilai (${finalScore})`
        : "Dinilai"
      : sub.status === "late"
        ? "Terlambat"
        : "Tertunda";

  const studentRaw = sub.studentId;
  const studentIdObj =
    studentRaw && typeof studentRaw === "object" && studentRaw._id
      ? {
          _id: String(studentRaw._id),
          name: String(studentRaw.name || "Siswa"),
          nisn: studentRaw.nisn ? String(studentRaw.nisn) : undefined,
        }
      : studentRaw
        ? { _id: String(studentRaw), name: "Siswa" }
        : null;

  const resolvedCourseClassId = courseClassDoc?._id
    ? String(courseClassDoc._id)
    : sub.courseClassId
      ? String(sub.courseClassId)
      : assignmentDoc?.courseClassId
        ? String(assignmentDoc.courseClassId)
        : quizDoc?.courseClassId
          ? String(quizDoc.courseClassId)
          : null;

  const rombelObj = courseClassDoc?.classRombelId as { name?: string } | null | undefined;
  const rombelName = rombelObj?.name ? String(rombelObj.name) : null;
  const courseClassName = courseClassDoc?.name
    ? String(courseClassDoc.name)
    : "-";

  const title = String(
    (isQuiz ? quizDoc?.title || assignmentDoc?.title : assignmentDoc?.title || quizDoc?.title) ||
      (isQuiz ? "Kuis" : "Tugas")
  );

  const targetId = assignmentDoc?._id
    ? String(assignmentDoc._id)
    : quizDoc?._id
      ? String(quizDoc._id)
      : sub.assignmentId
        ? String(sub.assignmentId)
        : sub.quizId
          ? String(sub.quizId)
          : null;

  const submissionIdStr = String(sub._id);

  return {
    _id: submissionIdStr,
    submissionType: isQuiz ? "kuis" : "tugas",
    isQuiz,
    title,
    studentId: studentIdObj,
    assignmentId: targetId
      ? {
          _id: targetId,
          title,
          courseClassId: resolvedCourseClassId,
        }
      : null,
    quizId: quizDoc?._id
      ? {
          _id: String(quizDoc._id),
          title: String(quizDoc.title || title),
          courseClassId: quizDoc.courseClassId ? String(quizDoc.courseClassId) : resolvedCourseClassId,
        }
      : null,
    courseClassId: resolvedCourseClassId,
    courseClassName,
    rombelName,
    status: sub.status || "turned_in",
    gradingStatus: effectiveGradingStatus,
    isPendingManual,
    isFinalGraded,
    hasEssayQuestions,
    gradingStatusLabel,
    score: finalScore,
    submittedAt: sub.submittedAt,
    gradedAt: isFinalGraded ? (sub.gradedAt ?? null) : null,
    targetId,
    gradingUrl: buildGradingDeepLink({
      targetId,
      studentId: studentIdObj?._id || null,
      submissionId: submissionIdStr,
    }),
  };
}
