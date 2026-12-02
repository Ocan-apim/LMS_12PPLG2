/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { Quiz, Assignment, CourseClass, Submission } from "@/models";
import mongoose from "mongoose";
import { calculateQuizMaxRawScore } from "@/lib/quiz-scoring";
import { isCourseClassArchived } from "@/lib/teacher-subject-assignments";
import {
  MAX_QUIZ_VIOLATIONS,
  draftAnswersToRecord,
  finalizeQuizAttempt,
  formatFinalizedQuizResult,
  getRemainingSeconds,
  isAttemptFinalized,
  sanitizeQuestionsForStudent,
  verifyStudentQuizClassMembership,
} from "@/lib/quiz-session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_req: Request, context: RouteContext) {
  const { session, error } = await requireRole([
    "siswa",
    "guru",
    "admin",
    "kurikulum",
    "kepsek",
  ]);
  if (error || !session) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "ID Kuis tidak valid" },
        { status: 404 }
      );
    }

    // 1. Resolve Quiz & Associated Assignment
    let quiz: any = await Quiz.findById(id).lean();
    let assignment: any = null;
    if (!quiz) {
      assignment = await Assignment.findById(id).lean();
      if (assignment && assignment.quizId) {
        quiz = await Quiz.findById(assignment.quizId).lean();
      }
    } else {
      assignment = await Assignment.findOne({
        quizId: quiz._id,
      }).lean();
    }

    if (!quiz) {
      return NextResponse.json(
        { success: false, message: "Kuis tidak ditemukan atau belum diterbitkan" },
        { status: 404 }
      );
    }

    // 2. Class Membership Check & Archive Status
    const courseClass: any = await CourseClass.findById(quiz.courseClassId)
      .populate("subjectId", "name code category")
      .lean();
    const isArchivedClass = isCourseClassArchived(courseClass);

    if (quiz.isPublished === false && !isArchivedClass) {
      return NextResponse.json(
        { success: false, message: "Kuis tidak ditemukan atau belum diterbitkan" },
        { status: 404 }
      );
    }

    const isStudent = session.role === "siswa";
    const isStaff = ["guru", "admin", "kurikulum", "kepsek"].includes(session.role);

    if (isStudent) {
      const enrolled = isArchivedClass
        ? Array.isArray(courseClass?.studentIds) &&
          courseClass.studentIds
            .map((sid: unknown) => String(sid))
            .includes(session.id)
        : await verifyStudentQuizClassMembership(session.id, courseClass);
      if (!enrolled) {
        return NextResponse.json(
          {
            success: false,
            message: "Akses ditolak: Anda tidak terdaftar di kelas kuis ini",
          },
          { status: 403 }
        );
      }
    }

    // 3. Check student's submission & enforce server-side expiration / violation limit
    let studentSubmission: any = null;
    if (isStudent) {
      const orConds: Record<string, unknown>[] = [
        { quizId: quiz._id, studentId: session.id },
      ];
      if (assignment?._id) {
        orConds.push({ assignmentId: assignment._id, studentId: session.id });
      }
      studentSubmission = await Submission.findOne({ $or: orConds })
        .sort({ createdAt: -1 })
        .lean();

      // If student has an active attempt that expired or hit max violations, auto-finalize on server!
      if (
        studentSubmission &&
        studentSubmission.startedAt &&
        !isAttemptFinalized(studentSubmission)
      ) {
        const now = new Date();
        const rem = getRemainingSeconds(quiz, studentSubmission, now.getTime());
        const vCount = Number(studentSubmission.violationCount) || 0;

        if (vCount >= MAX_QUIZ_VIOLATIONS || rem <= 0) {
          const reason =
            vCount >= MAX_QUIZ_VIOLATIONS ? "violation_limit" : "time_expired";
          const finalized = await finalizeQuizAttempt({
            quiz,
            assignment,
            submission: studentSubmission,
            reason,
            now,
          });
          studentSubmission = finalized.submission;
        }
      }
    }

    const isCompleted = isAttemptFinalized(studentSubmission);
    const maxScoreSummary = calculateQuizMaxRawScore(quiz.questions || []);
    const sanitizedQuestions = sanitizeQuestionsForStudent(quiz);

    const nowMs = Date.now();
    const durationSeconds = Math.max(1, Number(quiz.durationSeconds) || 60);
    const remainingSeconds = isCompleted
      ? 0
      : getRemainingSeconds(quiz, studentSubmission, nowMs);
    const isStarted = Boolean(
      studentSubmission && studentSubmission.startedAt && !isCompleted && remainingSeconds > 0
    );

    const result =
      isCompleted && studentSubmission
        ? formatFinalizedQuizResult(studentSubmission, quiz, assignment)
        : null;

    const savedAnswers =
      isStarted && studentSubmission
        ? draftAnswersToRecord(studentSubmission.draftAnswers)
        : {};

    const studentClassName =
      courseClass?.subjectId?.name || courseClass?.name || "Mata Pelajaran";

    return NextResponse.json(
      {
        success: true,
        data: {
          _id: quiz._id.toString(),
          assignmentId: assignment?._id ? String(assignment._id) : null,
          title: quiz.title,
          description:
            quiz.description ||
            "Kerjakan kuis dengan cermat dan teliti sebelum waktu berakhir.",
          durationSeconds,
          totalPoints: maxScoreSummary.maxRawScore || quiz.totalPoints || 100,
          maxRawScore: maxScoreSummary.maxRawScore,
          objectiveMaxRawScore: maxScoreSummary.objectiveMaxRawScore,
          essayMaxRawScore: maxScoreSummary.essayMaxRawScore,
          hasEssayQuestions: maxScoreSummary.hasEssayQuestions,
          normalizedMaxScore: 100,
          totalQuestions: sanitizedQuestions.length,
          courseClass: {
            _id: courseClass?._id?.toString() || quiz.courseClassId.toString(),
            name: isStudent ? studentClassName : courseClass?.name || "Mata Pelajaran",
            subjectName: courseClass?.subjectId?.name || courseClass?.name || "Mata Pelajaran",
            bannerColor: courseClass?.bannerColor || "blue",
          },
          isArchivedClass,
          isReadOnly: isStaff || isArchivedClass,
          isStaffView: isStaff,
          currentUserRole: session.role,
          currentUserId: session.id,
          comments: quiz.comments || [],
          isStarted,
          startedAt: studentSubmission?.startedAt || null,
          remainingSeconds,
          serverTime: new Date(nowMs).toISOString(),
          isCompleted,
          attemptStatus:
            studentSubmission?.attemptStatus ||
            (isCompleted ? "submitted" : isStarted ? "in_progress" : null),
          terminationReason: studentSubmission?.terminationReason || null,
          violationCount: Number(studentSubmission?.violationCount) || 0,
          maxViolations: MAX_QUIZ_VIOLATIONS,
          violations: Array.isArray(studentSubmission?.violations)
            ? studentSubmission.violations
            : [],
          savedAnswers,
          lastSavedAt: studentSubmission?.lastSavedAt || null,
          result,
          // Only expose questions to staff preview or once the student has actively started
          questions: isStaff || isStarted ? sanitizedQuestions : [],
        },
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
          Pragma: "no-cache",
          Expires: "0",
        },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat kuis";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
