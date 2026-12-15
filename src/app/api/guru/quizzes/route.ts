import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { Quiz, CourseClass, ClassPost } from "@/models";
import { calculateQuizMaxRawScore } from "@/lib/quiz-scoring";
import { isCourseClassArchived } from "@/lib/teacher-subject-assignments";
import { isSafeQuizImageUrl, sanitizeQuizRichText } from "@/lib/rich-text";
import { recordTeacherActivity } from "@/lib/teacher-activity-log";
import { validateQuizForPublish } from "@/lib/quiz-validation";

const MAX_QUIZ_DURATION_MINUTES = 300;
const MAX_QUIZ_DURATION_SECONDS = MAX_QUIZ_DURATION_MINUTES * 60;

function parseValidatedQuizDueDate(rawDueDate: unknown): {
  value: Date | null;
  error?: string;
} {
  if (rawDueDate === undefined || rawDueDate === null || rawDueDate === "") {
    return { value: null };
  }
  const d = new Date(String(rawDueDate));
  if (Number.isNaN(d.getTime())) {
    return {
      value: null,
      error: "Format batas waktu (deadline) kuis tidak valid.",
    };
  }
  return { value: d };
}

function resolveValidatedDurationSeconds(
  durationMinutes: unknown,
  durationSeconds: unknown
): { value?: number; error?: string } {
  if (durationMinutes !== undefined && durationMinutes !== null && durationMinutes !== "") {
    const mins = Number(durationMinutes);
    if (!Number.isFinite(mins) || mins <= 0) {
      return { error: "Durasi waktu (menit) harus berupa angka positif yang valid." };
    }
    if (mins > MAX_QUIZ_DURATION_MINUTES) {
      return {
        error: `Durasi waktu maksimal adalah ${MAX_QUIZ_DURATION_MINUTES} menit.`,
      };
    }
    return { value: Math.round(mins * 60) };
  }

  if (durationSeconds !== undefined && durationSeconds !== null && durationSeconds !== "") {
    const secs = Number(durationSeconds);
    if (!Number.isFinite(secs) || secs <= 0) {
      return { error: "Durasi waktu kuis harus lebih besar dari 0." };
    }
    if (secs > MAX_QUIZ_DURATION_SECONDS) {
      return {
        error: `Durasi waktu maksimal adalah ${MAX_QUIZ_DURATION_MINUTES} menit.`,
      };
    }
    return { value: Math.round(secs) };
  }

  return { value: 600 }; // sensible 10-minute default if omitted
}

export async function GET(req: Request) {
  const { session, error } = await requireRole(["guru", "admin"]);
  if (error || !session) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const courseClassId = searchParams.get("classId") || searchParams.get("courseClassId");

    const query: Record<string, unknown> = {
      teacherId: session.id,
    };
    if (courseClassId) {
      query.courseClassId = courseClassId;
    }

    const quizzes = await Quiz.find(query)
      .populate("courseClassId", "name code")
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({ success: true, data: quizzes });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat kuis";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { session, error } = await requireRole(["guru", "admin"]);
  if (error || !session) return error;

  try {
    await connectDB();
    const body = await req.json();

    const {
      title,
      courseClassId,
      durationMinutes,
      durationSeconds,
      questions,
      totalPoints,
      dueDate,
      isPublished,
    } = body;

    const shouldPublish = isPublished !== false;

    const resolvedDuration = resolveValidatedDurationSeconds(
      durationMinutes,
      durationSeconds
    );
    if (resolvedDuration.error || !resolvedDuration.value) {
      return NextResponse.json(
        { success: false, message: resolvedDuration.error || "Durasi kuis tidak valid" },
        { status: 400 }
      );
    }

    const parsedDueDate = parseValidatedQuizDueDate(dueDate);
    if (parsedDueDate.error) {
      return NextResponse.json(
        { success: false, message: parsedDueDate.error },
        { status: 400 }
      );
    }

    if (shouldPublish && (!title || !String(title).trim())) {
      return NextResponse.json(
        { success: false, message: "Nama kuis wajib diisi." },
        { status: 400 }
      );
    }

    if (!courseClassId) {
      return NextResponse.json(
        { success: false, message: "Pilih kelas untuk kuis ini" },
        { status: 400 }
      );
    }

    const courseClass = await CourseClass.findById(courseClassId);
    if (!courseClass) {
      return NextResponse.json(
        { success: false, message: "Kelas tidak ditemukan" },
        { status: 404 }
      );
    }

    if (session.role !== "guru") {
      return NextResponse.json(
        { success: false, message: "Akses ditolak: Hanya guru yang dapat membuat kuis" },
        { status: 403 }
      );
    }

    if (String(courseClass.teacherId) !== session.id) {
      return NextResponse.json(
        {
          success: false,
          message: "Akses ditolak: Anda bukan pengampu kelas ini",
        },
        { status: 403 }
      );
    }

    if (isCourseClassArchived(courseClass)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Kelas telah diarsipkan dan bersifat baca-saja. Tidak dapat membuat kuis baru.",
        },
        { status: 403 }
      );
    }

    const sanitizedQuestions = (Array.isArray(questions) ? questions : []).map((q: Record<string, unknown>, idx: number) => {
      const qText = sanitizeQuizRichText(q?.question ?? q?.prompt ?? "");
      const rawPts = q?.points !== undefined && q?.points !== null ? Number(q.points) : 10;
      const rawPtsFalse =
        q?.pointsFalse !== undefined && q?.pointsFalse !== null ? Number(q.pointsFalse) : 0;
      const rawImg = typeof q?.imageUrl === "string" ? q.imageUrl.trim() : "";

      return {
        id: String(q?.id || `q-${idx + 1}-${Date.now()}`),
        question: qText,
        type: q?.type === "essay" ? ("essay" as const) : ("pilihan_ganda" as const),
        imageUrl: rawImg && isSafeQuizImageUrl(rawImg) ? rawImg : undefined,
        options: Array.isArray(q?.options) ? q.options.map((o: unknown) => String(o ?? "").trim()) : [],
        correctAnswer: q?.correctAnswer !== undefined ? q.correctAnswer : "",
        points: Number.isFinite(rawPts) ? rawPts : 10,
        pointsFalse: Number.isFinite(rawPtsFalse) ? rawPtsFalse : 0,
      };
    });

    if (shouldPublish) {
      const pubValidation = validateQuizForPublish({
        title: typeof title === "string" ? title : "",
        questions: sanitizedQuestions,
      });
      if (!pubValidation.valid) {
        return NextResponse.json(
          {
            success: false,
            message: pubValidation.message || "Data kuis belum valid untuk dipublikasikan.",
            questionErrors: pubValidation.questionErrors,
          },
          { status: 400 }
        );
      }
    }

    const maxScoreSummary = calculateQuizMaxRawScore(sanitizedQuestions);
    const computedMaxRawPoints = maxScoreSummary.maxRawScore;
    const rawTotalPoints =
      computedMaxRawPoints > 0
        ? computedMaxRawPoints
        : Number.isFinite(Number(totalPoints))
          ? Number(totalPoints)
          : 0;

    const cleanTitle = typeof title === "string" ? title.trim() : "";

    const quiz = await Quiz.create({
      title: cleanTitle,
      description: body.description ? String(body.description).trim() : undefined,
      teacherId: session.id,
      courseClassId,
      durationSeconds: resolvedDuration.value,
      questions: sanitizedQuestions,
      totalPoints: rawTotalPoints,
      maxRawPoints: computedMaxRawPoints,
      dueDate: parsedDueDate.value ?? undefined,
      isPublished: shouldPublish,
    });

    if (shouldPublish) {
      // Post to class stream directly referencing the Quiz
      await ClassPost.create({
        courseClassId,
        teacherId: session.id,
        type: "quiz",
        title: `Ulangan Harian: ${cleanTitle}`,
        content: `${sanitizedQuestions.length} Soal • Poin Mentah Maksimal: ${rawTotalPoints} (Skala Nilai Akhir: 100)`,
        refId: quiz._id,
        comments: [],
      });

      await recordTeacherActivity({
        teacherId: session.id,
        teacherName: session.name,
        activityType: "create_quiz",
        recordType: "quiz",
        recordId: quiz._id,
        recordTitle: quiz.title,
        courseClassId,
        description: `Membuat kuis "${quiz.title}" (${sanitizedQuestions.length} soal)`,
      });
    }

    return NextResponse.json({ success: true, data: quiz }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal membuat kuis";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
