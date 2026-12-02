import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  finalizeQuizAttempt,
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

    const body = await req.json().catch(() => ({}));
    if (body?.confirm !== true) {
      return NextResponse.json(
        {
          success: false,
          message: "Konfirmasi keluar dari kuis diperlukan sebelum mengakhiri sesi.",
        },
        { status: 400 }
      );
    }

    if (!submission || !submission.startedAt) {
      return NextResponse.json(
        { success: false, message: "Sesi kuis belum dimulai." },
        { status: 400 }
      );
    }

    const incomingAnswers = normalizeIncomingAnswers(quiz, body?.answers);

    const finalized = await finalizeQuizAttempt({
      quiz,
      assignment,
      submission,
      incomingAnswers,
      reason: "explicit_exit",
    });

    return NextResponse.json({
      success: true,
      alreadyFinalized: finalized.alreadyFinalized,
      message:
        "Sesi kuis telah diakhiri secara permanen. Jawaban yang tersimpan telah dinilai.",
      data: {
        ...finalized.result,
        remainingSeconds: 0,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal mengakhiri sesi kuis";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
