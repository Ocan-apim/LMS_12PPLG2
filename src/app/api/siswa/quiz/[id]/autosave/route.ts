import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { Submission } from "@/models";
import {
  FINALIZED_ATTEMPT_STATUSES,
  MAX_QUIZ_VIOLATIONS,
  finalizeQuizAttempt,
  getRemainingSeconds,
  isAttemptFinalized,
  mergeDraftAnswers,
  normalizeIncomingAnswers,
  resolveStudentQuizContext,
} from "@/lib/quiz-session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PUT(req: Request, context: RouteContext) {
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
          message: "Sesi kuis belum dimulai.",
        },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const incomingAnswers = normalizeIncomingAnswers(quiz, body?.answers);
    const now = new Date();

    // Reject modifications to finalized attempts
    if (isAttemptFinalized(submission)) {
      const finalized = await finalizeQuizAttempt({
        quiz,
        assignment,
        submission,
        reason: submission.terminationReason || "normal_submit",
        now,
      });
      return NextResponse.json(
        {
          success: false,
          autoFinalized: true,
          message: "Sesi kuis sudah selesai dan tidak dapat diubah lagi.",
          data: finalized.result,
        },
        { status: 409 }
      );
    }

    // Enforce server-side timer expiration & violation limit
    const remainingSeconds = getRemainingSeconds(quiz, submission, now.getTime());
    const violationCount = Number(submission.violationCount) || 0;

    if (violationCount >= MAX_QUIZ_VIOLATIONS || remainingSeconds <= 0) {
      const reason =
        violationCount >= MAX_QUIZ_VIOLATIONS ? "violation_limit" : "time_expired";
      const finalized = await finalizeQuizAttempt({
        quiz,
        assignment,
        submission,
        incomingAnswers,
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
              : "Waktu pengerjaan kuis telah habis. Jawaban tersimpan telah dikumpulkan otomatis.",
          data: finalized.result,
        },
        { status: 409 }
      );
    }

    const mergedDrafts = mergeDraftAnswers(submission.draftAnswers, incomingAnswers, now);

    const updated = await Submission.findOneAndUpdate(
      {
        _id: submission._id,
        status: "assigned",
        attemptStatus: { $nin: FINALIZED_ATTEMPT_STATUSES },
      },
      {
        $set: {
          draftAnswers: mergedDrafts,
          lastSavedAt: now,
        },
      },
      { new: true }
    ).lean<Record<string, unknown> | null>();

    if (!updated) {
      const latest =
        (await Submission.findById(submission._id).lean<Record<string, unknown> | null>()) ||
        submission;
      const finalized = await finalizeQuizAttempt({
        quiz,
        assignment,
        submission: latest,
        reason: latest.terminationReason || "normal_submit",
        now,
      });
      return NextResponse.json(
        {
          success: false,
          autoFinalized: true,
          message: "Sesi kuis sudah berakhir.",
          data: finalized.result,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        savedAt: now.toISOString(),
        savedCount: mergedDrafts.length,
        remainingSeconds: getRemainingSeconds(quiz, updated, now.getTime()),
        violationCount: Number(updated.violationCount) || 0,
        maxViolations: MAX_QUIZ_VIOLATIONS,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan jawaban sementara";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
