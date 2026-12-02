import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import type { IQuizViolation } from "@/models/Submission";
import {
  normalizeIncomingAnswers,
  recordQuizViolation,
  resolveStudentQuizContext,
} from "@/lib/quiz-session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const ALLOWED_VIOLATION_TYPES: ReadonlySet<string> = new Set([
  "tab_switch",
  "window_blur",
  "fullscreen_exit",
  "visibility_hidden",
]);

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
        { success: false, message: "Sesi kuis belum dimulai." },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawType = typeof body?.type === "string" ? body.type : "tab_switch";
    const violationType: IQuizViolation["type"] = ALLOWED_VIOLATION_TYPES.has(rawType)
      ? (rawType as IQuizViolation["type"])
      : "tab_switch";
    const details = typeof body?.details === "string" ? body.details : undefined;
    const incomingAnswers = normalizeIncomingAnswers(quiz, body?.answers);

    const outcome = await recordQuizViolation({
      quiz,
      assignment,
      submission,
      type: violationType,
      details,
      incomingAnswers,
    });

    return NextResponse.json({
      success: true,
      data: outcome,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal mencatat pelanggaran kuis";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
