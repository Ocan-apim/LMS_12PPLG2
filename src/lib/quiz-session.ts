/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { Quiz, Assignment, CourseClass, Submission, User } from "@/models";
import type {
  IQuizDraftAnswer,
  IQuizViolation,
  QuizAttemptStatus,
  QuizTerminationReason,
} from "@/models/Submission";
import {
  evaluateQuizSubmission,
  getQuestionPointsFalse,
  getQuestionPointsTrue,
  resolveSubmissionScoring,
} from "@/lib/quiz-scoring";
import { isCourseClassArchived } from "@/lib/teacher-subject-assignments";

export const MAX_QUIZ_VIOLATIONS = 3;
export const VIOLATION_DEDUP_WINDOW_MS = 2500;

export const FINALIZED_SUBMISSION_STATUSES = ["graded", "turned_in", "late"] as const;
export const FINALIZED_ATTEMPT_STATUSES: QuizAttemptStatus[] = [
  "submitted",
  "terminated_violation",
  "terminated_exit",
  "terminated_timeout",
];

export type IncomingQuizAnswer = {
  questionId: string;
  answer: number | string | null;
};

export function isAttemptFinalized(submission: Record<string, any> | null | undefined): boolean {
  if (!submission) return false;
  if (
    typeof submission.status === "string" &&
    (FINALIZED_SUBMISSION_STATUSES as readonly string[]).includes(submission.status)
  ) {
    return true;
  }
  if (
    typeof submission.attemptStatus === "string" &&
    FINALIZED_ATTEMPT_STATUSES.includes(submission.attemptStatus as QuizAttemptStatus)
  ) {
    return true;
  }
  return false;
}

export function getRemainingSeconds(
  quiz: Record<string, any>,
  submission: Record<string, any> | null | undefined,
  nowMs: number = Date.now()
): number {
  const duration = Math.max(1, Number(quiz?.durationSeconds) || 60);
  if (!submission) return duration;
  if (isAttemptFinalized(submission)) return 0;
  if (!submission.startedAt) return duration;

  const startedMs = new Date(submission.startedAt).getTime();
  if (!Number.isFinite(startedMs)) return duration;

  const elapsed = Math.floor((nowMs - startedMs) / 1000);
  return Math.max(0, duration - Math.max(0, elapsed));
}

export function sanitizeQuestionsForStudent(quiz: Record<string, any>) {
  return (Array.isArray(quiz?.questions) ? quiz.questions : []).map((q: any) => ({
    id: String(q.id),
    type: q.type || "pilihan_ganda",
    question: q.question,
    imageUrl: q.imageUrl || undefined,
    options: Array.isArray(q.options) ? q.options : [],
    points: getQuestionPointsTrue(q),
    pointsFalse: getQuestionPointsFalse(q),
  }));
}

export function normalizeIncomingAnswers(
  quiz: Record<string, any>,
  rawInput: unknown
): IncomingQuizAnswer[] {
  if (!Array.isArray(rawInput)) return [];
  const validQuestionIds = new Set<string>(
    (Array.isArray(quiz?.questions) ? quiz.questions : []).map((q: any, idx: number) =>
      String(q.id || `q-${idx + 1}`)
    )
  );

  const map = new Map<string, number | string | null>();
  for (const item of rawInput) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    if (rec.questionId === undefined || rec.questionId === null) continue;
    const qId = String(rec.questionId);
    if (validQuestionIds.size > 0 && !validQuestionIds.has(qId)) continue;

    const val = rec.answer;
    if (val === undefined || val === null) {
      map.set(qId, null);
    } else if (typeof val === "number" && Number.isFinite(val)) {
      map.set(qId, val);
    } else if (typeof val === "string") {
      map.set(qId, val);
    }
  }

  return Array.from(map.entries()).map(([questionId, answer]) => ({
    questionId,
    answer,
  }));
}

export function mergeDraftAnswers(
  existingDrafts: IQuizDraftAnswer[] | null | undefined,
  incoming: IncomingQuizAnswer[],
  now: Date = new Date()
): IQuizDraftAnswer[] {
  const merged = new Map<string, IQuizDraftAnswer>();

  if (Array.isArray(existingDrafts)) {
    for (const item of existingDrafts) {
      if (!item || !item.questionId) continue;
      merged.set(String(item.questionId), {
        questionId: String(item.questionId),
        answer: item.answer ?? null,
        updatedAt: item.updatedAt ? new Date(item.updatedAt) : now,
      });
    }
  }

  for (const item of incoming) {
    merged.set(String(item.questionId), {
      questionId: String(item.questionId),
      answer: item.answer ?? null,
      updatedAt: now,
    });
  }

  return Array.from(merged.values());
}

export function draftAnswersToRecord(
  drafts: IQuizDraftAnswer[] | null | undefined
): Record<string, number | string> {
  const rec: Record<string, number | string> = {};
  if (!Array.isArray(drafts)) return rec;
  for (const item of drafts) {
    if (
      item &&
      item.questionId &&
      item.answer !== null &&
      item.answer !== undefined &&
      !(typeof item.answer === "string" && item.answer === "")
    ) {
      rec[String(item.questionId)] = item.answer;
    }
  }
  return rec;
}

export async function verifyStudentQuizClassMembership(
  studentId: string,
  courseClass: Record<string, any> | null
): Promise<boolean> {
  if (!courseClass) return false;
  const studentIds = Array.isArray(courseClass.studentIds)
    ? courseClass.studentIds.map((sid: unknown) => String(sid))
    : [];
  if (studentIds.includes(studentId)) return true;

  const studentUser = (await User.findById(studentId)
    .select("classId")
    .lean()) as { classId?: unknown } | null;
  const studentRombelId = studentUser?.classId ? String(studentUser.classId) : null;
  if (!studentRombelId) return false;

  const classRombelStr = courseClass.classRombelId
    ? String(courseClass.classRombelId)
    : null;
  const assignedRombelStrs = Array.isArray(courseClass.assignedRombelIds)
    ? courseClass.assignedRombelIds.map((r: unknown) => String(r))
    : [];

  if (
    studentRombelId === classRombelStr ||
    assignedRombelStrs.includes(studentRombelId)
  ) {
    await CourseClass.findByIdAndUpdate(courseClass._id, {
      $addToSet: { studentIds: studentId },
    });
    return true;
  }

  return false;
}

export async function resolveStudentQuizContext(
  id: string,
  studentId: string,
  options: { allowArchivedForRead?: boolean } = {}
): Promise<
  | { errorResponse: NextResponse }
  | {
      quiz: any;
      assignment: any;
      courseClass: any;
      isArchivedClass: boolean;
      submission: any | null;
      orConds: Record<string, unknown>[];
    }
> {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return {
      errorResponse: NextResponse.json(
        { success: false, message: "ID Kuis tidak valid" },
        { status: 404 }
      ),
    };
  }

  let quiz: any = await Quiz.findById(id).lean();
  let assignment: any = null;

  if (quiz) {
    assignment = await Assignment.findOne({
      quizId: quiz._id,
      isArchived: { $ne: true },
    }).lean();
  } else {
    assignment = await Assignment.findById(id).lean();
    if (assignment && assignment.quizId) {
      quiz = await Quiz.findById(assignment.quizId).lean();
    }
  }

  if (!quiz) {
    return {
      errorResponse: NextResponse.json(
        { success: false, message: "Kuis tidak ditemukan atau belum diterbitkan" },
        { status: 404 }
      ),
    };
  }

  const courseClass: any = await CourseClass.findById(quiz.courseClassId)
    .populate("subjectId", "name code category")
    .lean();
  const isArchivedClass = isCourseClassArchived(courseClass);

  if (isArchivedClass && !options.allowArchivedForRead) {
    return {
      errorResponse: NextResponse.json(
        {
          success: false,
          message:
            "Kelas ini telah diarsipkan dan bersifat baca-saja. Pengerjaan kuis sudah ditutup.",
        },
        { status: 403 }
      ),
    };
  }

  if (quiz.isPublished === false && !isArchivedClass) {
    return {
      errorResponse: NextResponse.json(
        { success: false, message: "Kuis tidak ditemukan atau belum diterbitkan" },
        { status: 404 }
      ),
    };
  }

  const enrolled = isArchivedClass
    ? Array.isArray(courseClass?.studentIds) &&
      courseClass.studentIds.map((sid: unknown) => String(sid)).includes(studentId)
    : await verifyStudentQuizClassMembership(studentId, courseClass);

  if (!enrolled) {
    return {
      errorResponse: NextResponse.json(
        {
          success: false,
          message: "Akses ditolak: Anda tidak terdaftar di kelas kuis ini",
        },
        { status: 403 }
      ),
    };
  }

  const orConds: Record<string, unknown>[] = [{ quizId: quiz._id, studentId }];
  if (assignment?._id) {
    orConds.push({ assignmentId: assignment._id, studentId });
  }

  const submission = await Submission.findOne({ $or: orConds })
    .sort({ createdAt: -1 })
    .lean();

  return {
    quiz,
    assignment,
    courseClass,
    isArchivedClass,
    submission,
    orConds,
  };
}

export function formatFinalizedQuizResult(
  submission: Record<string, any>,
  quiz: Record<string, any>,
  assignment: Record<string, any> | null
) {
  const resolved = resolveSubmissionScoring(submission, quiz, assignment);
  const qAnswers = Array.isArray(submission.quizAnswers) ? submission.quizAnswers : [];
  const totalQuestions = Array.isArray(quiz.questions) ? quiz.questions.length : qAnswers.length;
  const correctCount = qAnswers.filter((a: any) => a.isCorrect).length;
  const pendingEssayCount = qAnswers.filter(
    (a: any) =>
      a.questionType === "essay" &&
      (a.scoreAwarded === null || a.scoreAwarded === undefined || a.isGraded === false)
  ).length;
  const incorrectCount = Math.max(0, totalQuestions - correctCount - pendingEssayCount);

  const isPending = resolved.isPendingManual;

  return {
    submissionId: String(submission._id),
    quizId: String(quiz._id),
    assignmentId: assignment?._id ? String(assignment._id) : null,
    rawScore: isPending ? null : (resolved.rawScore ?? 0),
    maxRawScore: resolved.maxRawScore,
    objectiveRawScore: isPending ? null : resolved.objectiveRawScore,
    essayRawScore: isPending ? null : resolved.essayRawScore,
    normalizedScore: isPending ? null : resolved.normalizedScore,
    provisionalScore: isPending ? null : resolved.provisionalScore,
    gradingStatus: resolved.gradingStatus,
    isPendingManual: isPending,
    score: isPending ? null : (resolved.normalizedScore ?? submission.score ?? 0),
    maxScore: 100,
    feedback: isPending ? null : (submission.feedback || null),
    correctCount: isPending ? null : correctCount,
    incorrectCount: isPending ? null : incorrectCount,
    pendingEssayCount,
    totalQuestions,
    submittedAt: submission.submittedAt,
    gradedAt: isPending ? null : (submission.gradedAt || null),
    attemptStatus: submission.attemptStatus || "submitted",
    terminationReason: submission.terminationReason || "normal_submit",
    terminatedAt: submission.terminatedAt || submission.submittedAt || null,
    violationCount: Number(submission.violationCount) || 0,
    maxViolations: MAX_QUIZ_VIOLATIONS,
    violations: Array.isArray(submission.violations) ? submission.violations : [],
  };
}

function mapReasonToAttemptStatus(reason: QuizTerminationReason): QuizAttemptStatus {
  switch (reason) {
    case "violation_limit":
      return "terminated_violation";
    case "explicit_exit":
      return "terminated_exit";
    case "time_expired":
      return "terminated_timeout";
    default:
      return "submitted";
  }
}

/**
 * Atomically and idempotently finalizes an active quiz attempt using the
 * existing centralized grading engine (`evaluateQuizSubmission`).
 *
 * Guarantees:
 * - A quiz attempt can only be finalized once (atomic conditional update).
 * - Concurrent requests (e.g., timer expiration + 3rd violation + submit)
 *   will never create duplicate grading records or overwrite a completed score.
 * - Saved `draftAnswers` on the backend are merged with any latest `incomingAnswers`.
 */
export async function finalizeQuizAttempt(params: {
  quiz: Record<string, any>;
  assignment: Record<string, any> | null;
  submission: Record<string, any>;
  incomingAnswers?: IncomingQuizAnswer[];
  reason: QuizTerminationReason;
  now?: Date;
}): Promise<{
  alreadyFinalized: boolean;
  submission: Record<string, any>;
  result: ReturnType<typeof formatFinalizedQuizResult>;
}> {
  const { quiz, assignment, submission, reason } = params;
  const now = params.now || new Date();

  // Fast-path idempotency check
  if (isAttemptFinalized(submission)) {
    return {
      alreadyFinalized: true,
      submission,
      result: formatFinalizedQuizResult(submission, quiz, assignment),
    };
  }

  // Merge persisted backend drafts with any latest incoming answers
  const mergedDrafts = mergeDraftAnswers(
    submission.draftAnswers,
    params.incomingAnswers || [],
    now
  );

  // Authoritative grading via existing centralized quiz-scoring engine
  const evalResult = evaluateQuizSubmission(
    quiz.questions || [],
    mergedDrafts.map((d) => ({ questionId: d.questionId, answer: d.answer })),
    { isTeacherGrading: false }
  );

  const finalStatus = evalResult.submissionStatus;
  const finalScore =
    evalResult.gradingStatus === "completed" ? evalResult.normalizedScore : null;
  const attemptStatus = mapReasonToAttemptStatus(reason);

  const updateFields: Record<string, unknown> = {
    assignmentId: submission.assignmentId || assignment?._id || quiz._id,
    quizId: quiz._id,
    courseClassId: quiz.courseClassId,
    draftAnswers: mergedDrafts,
    quizAnswers: evalResult.quizAnswers,
    rawScore: evalResult.rawScore,
    maxRawScore: evalResult.maxRawScore,
    objectiveRawScore: evalResult.objectiveRawScore,
    essayRawScore: evalResult.essayRawScore,
    normalizedScore: evalResult.normalizedScore,
    provisionalScore: evalResult.provisionalScore,
    gradingStatus: evalResult.gradingStatus,
    score: finalScore,
    draftScore: evalResult.isPendingManual ? evalResult.provisionalScore : null,
    status: finalStatus,
    attemptStatus,
    terminationReason: reason,
    terminatedAt: now,
    lastSavedAt: now,
    submittedAt: now,
    gradedAt: finalStatus === "graded" ? now : undefined,
  };

  // Atomic guard: only finalize if STILL in-progress (status === "assigned" and not finalized)
  const updated = await Submission.findOneAndUpdate(
    {
      _id: submission._id,
      status: "assigned",
      attemptStatus: { $nin: FINALIZED_ATTEMPT_STATUSES },
    },
    { $set: updateFields },
    { new: true }
  ).lean<Record<string, any> | null>();

  if (!updated) {
    // Another concurrent request already finalized this attempt — return authoritative record
    const existingFinal =
      (await Submission.findById(submission._id).lean<Record<string, any> | null>()) ||
      submission;
    return {
      alreadyFinalized: true,
      submission: existingFinal,
      result: formatFinalizedQuizResult(existingFinal, quiz, assignment),
    };
  }

  return {
    alreadyFinalized: false,
    submission: updated,
    result: formatFinalizedQuizResult(updated, quiz, assignment),
  };
}

/**
 * Records a quiz violation server-side with deduplication and enforces the
 * maximum violation limit (3). On reaching the 3rd violation, immediately
 * finalizes and grades the attempt using saved + latest answers.
 */
export async function recordQuizViolation(params: {
  quiz: Record<string, any>;
  assignment: Record<string, any> | null;
  submission: Record<string, any>;
  type: IQuizViolation["type"];
  details?: string;
  incomingAnswers?: IncomingQuizAnswer[];
  now?: Date;
}) {
  const { quiz, assignment, submission, type, details, incomingAnswers = [] } = params;
  const now = params.now || new Date();

  if (isAttemptFinalized(submission)) {
    return {
      alreadyFinalized: true,
      deduplicated: false,
      terminated: true,
      violationCount: Number(submission.violationCount) || 0,
      maxViolations: MAX_QUIZ_VIOLATIONS,
      remainingSeconds: 0,
      terminationReason: (submission.terminationReason || "normal_submit") as QuizTerminationReason,
      result: formatFinalizedQuizResult(submission, quiz, assignment),
    };
  }

  // Always persist latest incoming answers first so no work is lost
  const mergedDrafts = mergeDraftAnswers(submission.draftAnswers, incomingAnswers, now);

  // Check if server timer already expired
  const remainingBefore = getRemainingSeconds(quiz, submission, now.getTime());
  if (remainingBefore <= 0) {
    const finalized = await finalizeQuizAttempt({
      quiz,
      assignment,
      submission: { ...submission, draftAnswers: mergedDrafts },
      incomingAnswers: [],
      reason: "time_expired",
      now,
    });
    return {
      alreadyFinalized: finalized.alreadyFinalized,
      deduplicated: false,
      terminated: true,
      violationCount: Number(finalized.submission.violationCount) || 0,
      maxViolations: MAX_QUIZ_VIOLATIONS,
      remainingSeconds: 0,
      terminationReason: "time_expired" as QuizTerminationReason,
      result: finalized.result,
    };
  }

  // Server-side deduplication: multiple browser events from one departure within 2.5s
  // count as a SINGLE violation.
  const dedupCutoff = new Date(now.getTime() - VIOLATION_DEDUP_WINDOW_MS);
  const violationEvent: IQuizViolation = {
    type,
    occurredAt: now,
    details: details ? String(details).slice(0, 200) : undefined,
  };

  // Atomic conditional increment: only increments if still active AND outside dedup window
  const incremented = await Submission.findOneAndUpdate(
    {
      _id: submission._id,
      status: "assigned",
      attemptStatus: { $nin: FINALIZED_ATTEMPT_STATUSES },
      $or: [
        { lastViolationAt: null },
        { lastViolationAt: { $exists: false } },
        { lastViolationAt: { $lte: dedupCutoff } },
      ],
    },
    {
      $inc: { violationCount: 1 },
      $push: { violations: violationEvent },
      $set: {
        lastViolationAt: now,
        draftAnswers: mergedDrafts,
        lastSavedAt: now,
      },
    },
    { new: true }
  ).lean<Record<string, any> | null>();

  if (!incremented) {
    // Either already finalized concurrently OR deduplicated within the window
    const fresh =
      (await Submission.findById(submission._id).lean<Record<string, any> | null>()) ||
      submission;
    if (isAttemptFinalized(fresh)) {
      return {
        alreadyFinalized: true,
        deduplicated: false,
        terminated: true,
        violationCount: Number(fresh.violationCount) || 0,
        maxViolations: MAX_QUIZ_VIOLATIONS,
        remainingSeconds: 0,
        terminationReason: (fresh.terminationReason || "normal_submit") as QuizTerminationReason,
        result: formatFinalizedQuizResult(fresh, quiz, assignment),
      };
    }

    // Still active & within dedup window: still persist any newer draft answers safely
    if (incomingAnswers.length > 0) {
      await Submission.updateOne(
        { _id: submission._id, status: "assigned" },
        { $set: { draftAnswers: mergedDrafts, lastSavedAt: now } }
      );
    }

    return {
      alreadyFinalized: false,
      deduplicated: true,
      terminated: false,
      violationCount: Number(fresh.violationCount) || 0,
      maxViolations: MAX_QUIZ_VIOLATIONS,
      remainingSeconds: getRemainingSeconds(quiz, fresh, now.getTime()),
      terminationReason: null,
      result: null,
    };
  }

  const newViolationCount = Number(incremented.violationCount) || 0;

  if (newViolationCount >= MAX_QUIZ_VIOLATIONS) {
    const finalized = await finalizeQuizAttempt({
      quiz,
      assignment,
      submission: incremented,
      incomingAnswers: [],
      reason: "violation_limit",
      now,
    });
    return {
      alreadyFinalized: finalized.alreadyFinalized,
      deduplicated: false,
      terminated: true,
      violationCount: newViolationCount,
      maxViolations: MAX_QUIZ_VIOLATIONS,
      remainingSeconds: 0,
      terminationReason: "violation_limit" as QuizTerminationReason,
      result: finalized.result,
    };
  }

  return {
    alreadyFinalized: false,
    deduplicated: false,
    terminated: false,
    violationCount: newViolationCount,
    maxViolations: MAX_QUIZ_VIOLATIONS,
    remainingSeconds: getRemainingSeconds(quiz, incremented, now.getTime()),
    terminationReason: null,
    result: null,
  };
}
