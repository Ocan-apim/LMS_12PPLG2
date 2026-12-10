import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireRole } from "@/lib/session";
import { connectDB } from "@/lib/mongodb";
import { CourseClass, Quiz } from "@/models";
import { isCourseClassArchived } from "@/lib/teacher-subject-assignments";
import {
  buildPublicId,
  generateCloudinaryUploadSignature,
  isCloudinaryConfigured,
  resolveUploadCategory,
  validateUploadFileDescriptor,
} from "@/lib/cloudinary";

const STAFF_ONLY_CATEGORIES = new Set([
  "materials",
  "assignments",
  "class-posts",
  "quiz-images",
]);

export async function POST(req: Request) {
  const { session, error } = await requireRole([
    "guru",
    "admin",
    "siswa",
    "kurikulum",
    "kepsek",
  ]);
  if (error || !session) return error;

  try {
    const body = await req.json().catch(() => ({}));
    const filename = typeof body?.filename === "string" ? body.filename.trim() : "";
    const mimeType =
      typeof body?.mimeType === "string"
        ? body.mimeType.trim()
        : "application/octet-stream";
    const size = typeof body?.size === "number" ? body.size : Number(body?.size || 0);
    const rawCategory =
      typeof body?.category === "string" ? body.category : body?.entityType;
    const entityId =
      typeof body?.entityId === "string" ? body.entityId.trim() : "";
    const courseClassId =
      typeof body?.courseClassId === "string" ? body.courseClassId.trim() : "";
    const quizId = typeof body?.quizId === "string" ? body.quizId.trim() : "";

    if (rawCategory === "profiles" || rawCategory === "avatars") {
      return NextResponse.json(
        { success: false, message: "Unggahan foto profil telah dinonaktifkan." },
        { status: 403 }
      );
    }

    const { category, folder } = resolveUploadCategory(rawCategory);

    // Enforce category-level role authorization
    if (
      STAFF_ONLY_CATEGORIES.has(category) &&
      session.role !== "guru" &&
      session.role !== "admin"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Akses ditolak: Anda tidak memiliki izin untuk mengunggah pada kategori ini.",
        },
        { status: 403 }
      );
    }

    if (
      category === "submissions" &&
      !["siswa", "guru", "admin"].includes(session.role)
    ) {
      return NextResponse.json(
        { success: false, message: "Akses ditolak untuk unggahan tugas." },
        { status: 403 }
      );
    }

    // Validate file descriptor (type & size)
    const validation = validateUploadFileDescriptor({
      filename,
      mimeType,
      size,
      category,
    });
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, message: validation.message },
        { status: 400 }
      );
    }

    // Validate resource ownership when courseClassId or quizId is provided
    if (courseClassId || quizId) {
      await connectDB();

      if (courseClassId) {
        if (!mongoose.Types.ObjectId.isValid(courseClassId)) {
          return NextResponse.json(
            { success: false, message: "ID kelas tidak valid." },
            { status: 400 }
          );
        }
        const cls = await CourseClass.findById(courseClassId)
          .select("teacherId isActive isArchived")
          .lean<{ teacherId?: unknown; isActive?: boolean; isArchived?: boolean } | null>();
        if (!cls) {
          return NextResponse.json(
            { success: false, message: "Kelas tidak ditemukan." },
            { status: 404 }
          );
        }
        if (session.role === "guru" && String(cls.teacherId) !== session.id) {
          return NextResponse.json(
            {
              success: false,
              message: "Akses ditolak: Anda bukan pengampu kelas ini.",
            },
            { status: 403 }
          );
        }
        if (isCourseClassArchived(cls)) {
          return NextResponse.json(
            {
              success: false,
              message: "Kelas sudah diarsipkan dan bersifat baca-saja.",
            },
            { status: 403 }
          );
        }
      }

      if (quizId) {
        if (!mongoose.Types.ObjectId.isValid(quizId)) {
          return NextResponse.json(
            { success: false, message: "ID kuis tidak valid." },
            { status: 400 }
          );
        }
        const quiz = await Quiz.findById(quizId)
          .select("teacherId")
          .lean<{ teacherId?: unknown } | null>();
        if (!quiz) {
          return NextResponse.json(
            { success: false, message: "Kuis tidak ditemukan." },
            { status: 404 }
          );
        }
        if (session.role === "guru" && String(quiz.teacherId) !== session.id) {
          return NextResponse.json(
            {
              success: false,
              message: "Akses ditolak: Anda tidak berhak mengubah kuis guru lain.",
            },
            { status: 403 }
          );
        }
      }
    }

    // If Cloudinary is not configured in local dev, signal client to use /api/upload fallback
    if (!isCloudinaryConfigured()) {
      const isVercel = Boolean(process.env.VERCEL || process.env.NOW_REGION);
      if (isVercel || process.env.NODE_ENV === "production") {
        return NextResponse.json(
          {
            success: false,
            message:
              "Cloudinary belum dikonfigurasi di environment variables server.",
          },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        data: {
          mode: "local",
          fallbackUrl: "/api/upload",
          category,
          folder,
          resourceType: validation.resourceType,
          entityId: entityId || undefined,
        },
      });
    }

    const publicId = buildPublicId(filename, session.id);
    const signed = generateCloudinaryUploadSignature({
      folder,
      publicId,
      resourceType: validation.resourceType,
    });

    return NextResponse.json({
      success: true,
      data: {
        mode: "cloudinary",
        category,
        entityId: entityId || undefined,
        ...signed,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal membuat signature upload.";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
