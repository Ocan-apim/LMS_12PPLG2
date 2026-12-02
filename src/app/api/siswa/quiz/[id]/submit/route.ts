import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { validateContent } from "@/lib/profanity-filter";
import type { QuizTerminationReason } from "@/models/Submission";
import {
  MAX_QUIZ_VIOLATIONS,
  finalizeQuizAttempt,
  getRemainingSeconds,
  isAttemptFinalized,
  normalizeIncomingAnswers,
  resolveStudentQuizContext,
} from "@/lib/quiz-session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(req: Request, context: RouteContext) {
  const { session, error } = await requireRole(["siswa"]);
  if (error || !session) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const resolved = await resolveStudentQuizContext(id, session.id);
    if ("errorResponse" in resolved) return resolved.errorResponse;

    const { quiz, assignment, submission } = resolved;

    if (!submission || !submission.startedAt) {
      return NextResponse.json(
        {
          success: false,
          message: "Sesi kuis belum dimulai. Harap mulai kuis terlebih dahulu.",
        },
        { status: 400 }
      );
    }

    // Idempotent handling: if already submitted/terminated, return authoritative saved result
    // without re-grading or creating duplicate records.
    if (isAttemptFinalized(submission)) {
      const existing = await finalizeQuizAttempt({
        quiz,
        assignment,
        submission,
        reason: submission.terminationReason || "normal_submit",
      });
      return NextResponse.json({
        success: true,
        alreadySubmitted: true,
        message: "Kuis sudah selesai dikumpulkan sebelumnya.",
        data: existing.result,
      });
    }

    const body = await req.json().catch(() => ({}));
    const incomingAnswers = normalizeIncomingAnswers(quiz, body?.answers);
    const now = new Date();

    const remainingSeconds = getRemainingSeconds(quiz, submission, now.getTime());
    const violationCount = Number(submission.violationCount) || 0;

    // Determine authoritative termination reason on server
    let reason: QuizTerminationReason = "normal_submit";
    if (violationCount >= MAX_QUIZ_VIOLATIONS) {
      reason = "violation_limit";
    } else if (remainingSeconds <= 0 || body?.reason === "time_expired") {
      reason = "time_expired";
    }

    // Only enforce profanity check on voluntary normal submissions (never block forced timeout/violation termination)
    if (reason === "normal_submit") {
      for (const item of incomingAnswers) {
        if (typeof item.answer === "string" && item.answer.trim()) {
          const ansValidation = validateContent(item.answer);
          if (!ansValidation.isValid) {
            return NextResponse.json(
              { success: false, message: ansValidation.message },
              { status: 400 }
            );
          }
        }
      }
    }

    const finalized = await finalizeQuizAttempt({
      quiz,
      assignment,
      submission,
      incomingAnswers,
      reason,
      now,
    });

    return NextResponse.json({
      success: true,
      alreadySubmitted: finalized.alreadyFinalized,
      message: finalized.result.isPendingManual
        ? "Kuis berhasil dikumpulkan. Menunggu penilaian manual guru untuk soal essay."
        : reason === "time_expired"
          ? "Waktu habis. Kuis telah diselesaikan secara otomatis."
          : "Kuis berhasil diselesaikan",
      data: finalized.result,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal mengumpulkan kuis";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
