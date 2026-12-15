import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  Assignment,
  ClassPost,
  CourseClass,
  MediaAsset,
  Quiz,
  Submission,
} from "@/models";
import {
  calculateQuizMaxRawScore,
  evaluateQuizSubmission,
} from "@/lib/quiz-scoring";
import { isCourseClassArchived } from "@/lib/teacher-subject-assignments";
import { isSafeQuizImageUrl, sanitizeQuizRichText } from "@/lib/rich-text";
import { deleteStoredFile } from "@/lib/storage";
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

    const nextIsPublished =
      isPublished !== undefined
        ? Boolean(isPublished)
        : Boolean(existingQuiz.isPublished);

    if (nextIsPublished && title !== undefined && !String(title).trim()) {
      return NextResponse.json(
        { success: false, message: "Nama kuis wajib diisi." },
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
      computedMaxRawPoints = calculateQuizMaxRawScore(sanitizedQuestions).maxRawScore;
    }

    const effectiveTitle =
      title !== undefined ? String(title).trim() : String(existingQuiz.title || "");
    const effectiveQuestions =
      sanitizedQuestions !== undefined ? sanitizedQuestions : existingQuiz.questions;

    if (nextIsPublished) {
      const pubValidation = validateQuizForPublish({
        title: effectiveTitle,
        questions: effectiveQuestions,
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
    if (dueDate !== undefined) {
      const parsedDueDate = parseValidatedQuizDueDate(dueDate);
      if (parsedDueDate.error) {
        return NextResponse.json(
          { success: false, message: parsedDueDate.error },
          { status: 400 }
        );
      }
      updateFields.dueDate = parsedDueDate.value;
    }
    if (isPublished !== undefined) updateFields.isPublished = Boolean(isPublished);

    const updated = await Quiz.findByIdAndUpdate(id, updateFields, { new: true }).populate(
      "courseClassId",
      "name code"
    );

    // Sync Quiz Title & Summary across ClassPost (class dashboard) and linked Assignment
    if (updated && nextIsPublished) {
      const qCount = Array.isArray(updated.questions) ? updated.questions.length : 0;
      const postTitle = `Ulangan Harian: ${updated.title}`;
      const postContent = `${qCount} Soal • Poin Mentah Maksimal: ${updated.totalPoints} (Skala Nilai Akhir: 100)`;

      const existingPosts = await ClassPost.countDocuments({
        refId: updated._id,
        type: "quiz",
      });

      if (existingPosts > 0) {
        await ClassPost.updateMany(
          { refId: updated._id, type: "quiz" },
          { $set: { title: postTitle, content: postContent } }
        );
      } else if (!existingQuiz.isPublished) {
        await ClassPost.create({
          courseClassId: existingQuiz.courseClassId,
          teacherId: existingQuiz.teacherId,
          type: "quiz",
          title: postTitle,
          content: postContent,
          refId: updated._id,
          comments: [],
        });
      }

      await Assignment.updateMany(
        { quizId: updated._id },
        { $set: { title: updated.title, isPublished: true } }
      );
    }

    // Automatic Regrade when answer keys or scoring points change on a published quiz
    let regradedCount = 0;
    if (updated && nextIsPublished && Array.isArray(sanitizedQuestions)) {
      const oldQuestions = Array.isArray(existingQuiz.questions)
        ? existingQuiz.questions
        : [];
      const oldById = new Map<string, Record<string, unknown>>(
        oldQuestions.map((oq: Record<string, unknown>) => [String(oq.id), oq])
      );

      const changedKeys: Array<{
        questionId: string;
        previousCorrectAnswer: unknown;
        newCorrectAnswer: unknown;
      }> = [];

      for (const nq of sanitizedQuestions) {
        const oq = oldById.get(String(nq.id));
        if (!oq) continue;
        const keyChanged =
          nq.type === "pilihan_ganda" &&
          String(oq.correctAnswer ?? "") !== String(nq.correctAnswer ?? "");
        const ptsChanged =
          Number(oq.points ?? 10) !== Number(nq.points ?? 10) ||
          Number(oq.pointsFalse ?? 0) !== Number(nq.pointsFalse ?? 0);

        if (keyChanged || ptsChanged) {
          changedKeys.push({
            questionId: String(nq.id),
            previousCorrectAnswer: oq.correctAnswer,
            newCorrectAnswer: nq.correctAnswer,
          });
        }
      }

      if (changedKeys.length > 0) {
        const linkedAssignments = await Assignment.find({ quizId: updated._id })
          .select("_id")
          .lean();
        const linkedAssignmentIds = linkedAssignments.map((a) => a._id);

        const submittedAttempts = await Submission.find({
          $or: [
            { quizId: updated._id },
            ...(linkedAssignmentIds.length > 0
              ? [{ assignmentId: { $in: linkedAssignmentIds } }]
              : []),
          ],
          status: { $ne: "assigned" },
          attemptStatus: { $ne: "in_progress" },
        }).lean();

        if (submittedAttempts.length > 0) {
          const bulkOps = submittedAttempts.map((sub) => {
            // Preserve existing essay manual scores while re-evaluating objective answers
            const essayScores: Record<string, number | null | undefined> = {};
            for (const ans of Array.isArray(sub.quizAnswers) ? sub.quizAnswers : []) {
              if (
                ans?.questionType === "essay" &&
                ans?.isGraded &&
                typeof ans?.scoreAwarded === "number"
              ) {
                essayScores[String(ans.questionId)] = ans.scoreAwarded;
              }
            }

            const evaluation = evaluateQuizSubmission(
              updated.questions,
              sub.quizAnswers,
              { isTeacherGrading: true, essayScores }
            );

            const nextNormalized =
              evaluation.gradingStatus === "completed"
                ? evaluation.normalizedScore
                : evaluation.provisionalScore;

            return {
              updateOne: {
                filter: { _id: sub._id },
                update: {
                  $set: {
                    quizAnswers: evaluation.quizAnswers,
                    rawScore: evaluation.rawScore,
                    maxRawScore: evaluation.maxRawScore,
                    objectiveRawScore: evaluation.objectiveRawScore,
                    essayRawScore: evaluation.essayRawScore,
                    normalizedScore: evaluation.normalizedScore,
                    provisionalScore: evaluation.provisionalScore,
                    score: nextNormalized,
                    gradingStatus: evaluation.gradingStatus,
                    status: evaluation.submissionStatus,
                  },
                },
              },
            };
          });

          await Submission.bulkWrite(bulkOps);
          regradedCount = submittedAttempts.length;
        }

        const now = new Date();
        await Quiz.findByIdAndUpdate(updated._id, {
          $push: {
            regradeAuditLogs: {
              $each: changedKeys.map((ck) => ({
                teacherId: session.id,
                questionId: ck.questionId,
                previousCorrectAnswer: ck.previousCorrectAnswer,
                newCorrectAnswer: ck.newCorrectAnswer,
                regradedSubmissionCount: regradedCount,
                status: "completed" as const,
                regradedAt: now,
              })),
            },
          },
        });
      }
    }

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

    return NextResponse.json({
      success: true,
      data: updated,
      regradedCount,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memperbarui kuis";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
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

    if (session.role === "guru" && String(existingQuiz.teacherId) !== session.id) {
      return NextResponse.json(
        { success: false, message: "Akses ditolak: Anda bukan pemilik kuis ini" },
        { status: 403 }
      );
    }

    if (existingQuiz.isPublished) {
      return NextResponse.json(
        {
          success: false,
          message: "Hanya kuis berstatus draf yang dapat dihapus langsung.",
        },
        { status: 400 }
      );
    }

    await Quiz.findByIdAndDelete(id);
    await ClassPost.deleteMany({ refId: id, type: "quiz" });

    return NextResponse.json({
      success: true,
      message: "Draf kuis berhasil dihapus.",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal menghapus draf kuis";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
