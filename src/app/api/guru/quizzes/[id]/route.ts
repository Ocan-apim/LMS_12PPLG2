import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { Quiz, CourseClass, MediaAsset } from "@/models";
import { calculateQuizMaxRawScore } from "@/lib/quiz-scoring";
import { isCourseClassArchived } from "@/lib/teacher-subject-assignments";
import { isSafeQuizImageUrl, sanitizeQuizRichText } from "@/lib/rich-text";
import { deleteStoredFile } from "@/lib/storage";
import { recordTeacherActivity } from "@/lib/teacher-activity-log";

const MAX_QUIZ_DURATION_MINUTES = 300;
const MAX_QUIZ_DURATION_SECONDS = MAX_QUIZ_DURATION_MINUTES * 60;

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_req: Request, context: RouteContext) {
  const { session, error } = await requireRole(["guru", "admin", "kepsek"]);
  if (error || !session) return error;

  try {
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Kuis tidak ditemukan" },
        { status: 404 }
      );
    }

    await connectDB();

    const quiz = await Quiz.findById(id).populate(
      "courseClassId",
      "name code teacherId studentIds isActive isArchived archivedAt"
    );
    if (!quiz) {
      return NextResponse.json(
        { success: false, message: "Kuis tidak ditemukan" },
        { status: 404 }
      );
    }

    if (session.role === "guru") {
      const quizTeacherId = String(quiz.teacherId || "");
      const classTeacherId =
        quiz.courseClassId && typeof quiz.courseClassId === "object"
          ? String((quiz.courseClassId as { teacherId?: unknown }).teacherId || "")
          : "";
      if (quizTeacherId !== session.id && classTeacherId !== session.id) {
        return NextResponse.json(
          { success: false, message: "Akses ditolak: Anda bukan pemilik kuis ini" },
          { status: 403 }
        );
      }
    }

    return NextResponse.json({ success: true, data: quiz });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PUT(req: Request, context: RouteContext) {
  const { session, error } = await requireRole(["guru", "admin"]);
  if (error || !session) return error;

  try {
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Kuis tidak ditemukan" },
        { status: 404 }
      );
    }

    await connectDB();
    const existingQuiz = await Quiz.findById(id);
    if (!existingQuiz) {
      return NextResponse.json(
        { success: false, message: "Kuis tidak ditemukan" },
        { status: 404 }
      );
    }

    const parentCourseClass = existingQuiz.courseClassId
      ? await CourseClass.findById(existingQuiz.courseClassId)
          .select("teacherId isActive isArchived")
          .lean()
      : null;

    if (parentCourseClass && isCourseClassArchived(parentCourseClass)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Kelas telah diarsipkan dan bersifat baca-saja. Tidak dapat mengubah kuis.",
        },
        { status: 403 }
      );
    }

    if (session.role === "guru" && String(existingQuiz.teacherId) !== session.id) {
      if (
        !parentCourseClass ||
        String((parentCourseClass as { teacherId?: unknown }).teacherId) !== session.id
      ) {
        return NextResponse.json(
          { success: false, message: "Akses ditolak: Anda bukan pemilik kuis ini" },
          { status: 403 }
        );
      }
    }

    const body = await req.json();
    const {
      title,
      description,
      durationMinutes,
      durationSeconds,
      questions,
      totalPoints,
      dueDate,
      isPublished,
    } = body;

    if (title !== undefined && !String(title).trim()) {
      return NextResponse.json(
        { success: false, message: "Judul kuis tidak boleh kosong" },
        { status: 400 }
      );
    }

    let validatedDurationSeconds: number | undefined = undefined;
    if (durationMinutes !== undefined && durationMinutes !== null && durationMinutes !== "") {
      const mins = Number(durationMinutes);
      if (!Number.isFinite(mins) || mins <= 0 || mins > MAX_QUIZ_DURATION_MINUTES) {
        return NextResponse.json(
          {
            success: false,
            message: `Durasi waktu (menit) harus antara 1 hingga ${MAX_QUIZ_DURATION_MINUTES} menit.`,
          },
          { status: 400 }
        );
      }
      validatedDurationSeconds = Math.round(mins * 60);
    } else if (durationSeconds !== undefined) {
      const secs = Number(durationSeconds);
      if (!Number.isFinite(secs) || secs <= 0 || secs > MAX_QUIZ_DURATION_SECONDS) {
        return NextResponse.json(
          {
            success: false,
            message: `Durasi waktu kuis harus valid (maksimal ${MAX_QUIZ_DURATION_MINUTES} menit).`,
          },
          { status: 400 }
        );
      }
      validatedDurationSeconds = Math.round(secs);
    }

    const previousImageUrls = new Set<string>(
      (Array.isArray(existingQuiz.questions) ? existingQuiz.questions : [])
        .map((q: { imageUrl?: string }) => (typeof q?.imageUrl === "string" ? q.imageUrl.trim() : ""))
        .filter(Boolean)
    );

    let sanitizedQuestions = undefined;
    let computedMaxRawPoints = undefined;
    if (Array.isArray(questions)) {
      sanitizedQuestions = questions.map((q: Record<string, unknown>, idx: number) => {
        const qText = sanitizeQuizRichText(
          q?.question ?? q?.prompt ?? `Pertanyaan ${idx + 1}`
        );
        const rawPts = q?.points !== undefined && q?.points !== null ? Number(q.points) : 10;
        const rawPtsFalse =
          q?.pointsFalse !== undefined && q?.pointsFalse !== null ? Number(q.pointsFalse) : 0;
        const rawImg = typeof q?.imageUrl === "string" ? q.imageUrl.trim() : "";

        return {
          id: String(q?.id || `q-${idx + 1}-${Date.now()}`),
          question: qText || `Pertanyaan ${idx + 1}`,
          type: q?.type === "essay" ? ("essay" as const) : ("pilihan_ganda" as const),
          imageUrl: rawImg && isSafeQuizImageUrl(rawImg) ? rawImg : undefined,
          options: Array.isArray(q?.options) ? q.options.map((o: unknown) => String(o || "").trim()) : [],
          correctAnswer: q?.correctAnswer !== undefined && q?.correctAnswer !== "" ? q.correctAnswer : 0,
          points: Number.isFinite(rawPts) ? rawPts : 10,
          pointsFalse: Number.isFinite(rawPtsFalse) ? rawPtsFalse : 0,
        };
      });
      computedMaxRawPoints = calculateQuizMaxRawScore(sanitizedQuestions).maxRawScore;
    }

    const updateFields: Record<string, unknown> = {};
    if (title !== undefined) updateFields.title = String(title).trim();
    if (description !== undefined) updateFields.description = String(description).trim();
    if (validatedDurationSeconds !== undefined) {
      updateFields.durationSeconds = validatedDurationSeconds;
    }
    if (sanitizedQuestions !== undefined) updateFields.questions = sanitizedQuestions;
    if (computedMaxRawPoints !== undefined) {
      updateFields.totalPoints = computedMaxRawPoints;
      updateFields.maxRawPoints = computedMaxRawPoints;
    } else if (totalPoints !== undefined) {
      updateFields.totalPoints = Number(totalPoints);
    }
    if (dueDate !== undefined) updateFields.dueDate = dueDate ? new Date(dueDate) : undefined;
    if (isPublished !== undefined) updateFields.isPublished = Boolean(isPublished);

    const updated = await Quiz.findByIdAndUpdate(id, updateFields, { new: true }).populate(
      "courseClassId",
      "name code"
    );

    // Clean up removed quiz images ONLY if no other quiz/question references them
    if (sanitizedQuestions !== undefined && previousImageUrls.size > 0) {
      const nextImageUrls = new Set<string>(
        sanitizedQuestions.map((q) => q.imageUrl || "").filter(Boolean)
      );
      for (const oldUrl of previousImageUrls) {
        if (!nextImageUrls.has(oldUrl)) {
          const stillReferenced = await Quiz.findOne({
            "questions.imageUrl": oldUrl,
          })
            .select("_id")
            .lean();
          if (!stillReferenced) {
            const deleted = await deleteStoredFile(oldUrl);
            if (deleted) {
              await MediaAsset.deleteMany({ secureUrl: oldUrl }).catch(() => {});
            }
          }
        }
      }
    }

    if (updated) {
      await recordTeacherActivity({
        teacherId: session.id,
        teacherName: session.name,
        activityType: "update_quiz",
        recordType: "quiz",
        recordId: updated._id,
        recordTitle: updated.title,
        courseClassId: updated.courseClassId?._id || updated.courseClassId || existingQuiz.courseClassId,
        description: `Memperbarui kuis "${updated.title}"`,
      });
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memperbarui kuis";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
