import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { Submission } from "@/models";
import {
  MAX_QUIZ_VIOLATIONS,
  draftAnswersToRecord,
  finalizeQuizAttempt,
  getRemainingSeconds,
  isAttemptFinalized,
  resolveStudentQuizContext,
  sanitizeQuestionsForStudent,
} from "@/lib/quiz-session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(_req: Request, context: RouteContext) {
  const { session, error } = await requireRole(["siswa"]);
  if (error || !session) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const resolved = await resolveStudentQuizContext(id, session.id);
    if ("errorResponse" in resolved) return resolved.errorResponse;

    const { quiz, assignment, submission: existingSubmission } = resolved;

    const now = new Date();
    const durationSeconds = Math.max(1, Number(quiz.durationSeconds) || 60);
    const questions = sanitizeQuestionsForStudent(quiz);

    if (existingSubmission) {
      // Terminated or submitted attempts can NEVER be reopened or resumed
      if (isAttemptFinalized(existingSubmission)) {
        const finalized = await finalizeQuizAttempt({
          quiz,
          assignment,
          submission: existingSubmission,
          reason: existingSubmission.terminationReason || "normal_submit",
          now,
        });
        return NextResponse.json(
          {
            success: false,
            alreadyFinalized: true,
            message:
              existingSubmission.terminationReason === "violation_limit"
                ? "Kuis telah dihentikan otomatis karena batas pelanggaran tercapai dan tidak dapat dibuka kembali."
                : existingSubmission.terminationReason === "explicit_exit"
                  ? "Anda telah keluar dari kuis ini secara permanen dan tidak dapat melanjutkannya kembali."
                  : "Kuis sudah selesai dikerjakan dan tidak dapat diulang kembali.",
            data: finalized.result,
          },
          { status: 400 }
        );
      }

      // Active attempt: verify server-side remaining time & violation count
      let activeSub = existingSubmission;
      if (!activeSub.startedAt) {
        const updated = await Submission.findByIdAndUpdate(
          activeSub._id,
          {
            $set: {
              startedAt: now,
              attemptStatus: "in_progress",
            },
          },
          { new: true }
        ).lean();
        if (updated) activeSub = updated;
      }

      const remainingSeconds = getRemainingSeconds(quiz, activeSub, now.getTime());
      const violationCount = Number(activeSub.violationCount) || 0;

      if (violationCount >= MAX_QUIZ_VIOLATIONS || remainingSeconds <= 0) {
        const reason =
          violationCount >= MAX_QUIZ_VIOLATIONS ? "violation_limit" : "time_expired";
        const finalized = await finalizeQuizAttempt({
          quiz,
          assignment,
          submission: activeSub,
          reason,
          now,
        });
        return NextResponse.json(
          {
            success: false,
            autoFinalized: true,
            terminationReason: reason,
            message:
              reason === "violation_limit"
                ? "Kuis telah dihentikan otomatis karena batas pelanggaran tercapai."
                : "Waktu pengerjaan kuis telah habis.",
            data: finalized.result,
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: "Sesi kuis aktif dipulihkan",
        data: {
          startedAt: activeSub.startedAt,
          durationSeconds,
          remainingSeconds,
          serverTime: now.toISOString(),
          isExpired: false,
          violationCount,
          maxViolations: MAX_QUIZ_VIOLATIONS,
          savedAnswers: draftAnswersToRecord(activeSub.draftAnswers),
          questions,
        },
      });
    }

    // Create new authoritative exam attempt
    try {
      await Submission.create({
        assignmentId: assignment?._id || quiz._id,
        quizId: quiz._id,
        studentId: session.id,
        courseClassId: quiz.courseClassId,
        status: "assigned",
        attemptStatus: "in_progress",
        gradingStatus: "not_started",
        violationCount: 0,
        violations: [],
        draftAnswers: [],
        startedAt: now,
        submittedAt: now,
      });
    } catch (createErr: unknown) {
      // Handle rare concurrent double-click race on unique index
      const isDuplicate =
        typeof createErr === "object" &&
        createErr !== null &&
        "code" in createErr &&
        (createErr as { code?: number }).code === 11000;
      if (!isDuplicate) throw createErr;

      const existing = await Submission.findOne({
        quizId: quiz._id,
        studentId: session.id,
      }).lean<{
        startedAt?: Date;
        violationCount?: number;
        draftAnswers?: Array<{ questionId: string; answer: number | string | null; updatedAt?: Date }>;
      } | null>();
      if (existing) {
        const rem = getRemainingSeconds(quiz, existing, now.getTime());
        return NextResponse.json({
          success: true,
          message: "Sesi kuis aktif dipulihkan",
          data: {
            startedAt: existing.startedAt || now,
            durationSeconds,
            remainingSeconds: rem,
            serverTime: now.toISOString(),
            isExpired: rem <= 0,
            violationCount: Number(existing.violationCount) || 0,
            maxViolations: MAX_QUIZ_VIOLATIONS,
            savedAnswers: draftAnswersToRecord(existing.draftAnswers),
            questions,
          },
        });
      }
    }

    return NextResponse.json({
      success: true,
      message: "Kuis berhasil dimulai",
      data: {
        startedAt: now.toISOString(),
        durationSeconds,
        remainingSeconds: durationSeconds,
        serverTime: now.toISOString(),
        isExpired: false,
        violationCount: 0,
        maxViolations: MAX_QUIZ_VIOLATIONS,
        savedAnswers: {},
        questions,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memulai kuis";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
