import { NextResponse } from "next/server";
import path from "node:path";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { CourseClass, MediaAsset, Quiz } from "@/models";
import { deleteStoredFile, uploadFile } from "@/lib/storage";
import { isCourseClassArchived } from "@/lib/teacher-subject-assignments";
import { isSafeQuizImageUrl } from "@/lib/rich-text";

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

const ALLOWED_IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

/**
 * Verifies actual image file signature (magic bytes) to prevent spoofed file extensions.
 */
function detectImageMagicType(buffer: Buffer): "image/png" | "image/jpeg" | "image/webp" | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

function isQuizImageStorageUrl(url: string): boolean {
  if (!isSafeQuizImageUrl(url)) return false;
  return (
    url.startsWith("/uploads/quiz-images/") ||
    url.includes("/learnix/quiz-images/") ||
    url.includes("/quiz-images/")
  );
}

/**
 * POST /api/guru/quizzes/upload-image
 * Authorized Guru upload for quiz question images using persistent cloud storage
 * (Cloudinary / Supabase in production, local fallback in local dev).
 */
export async function POST(req: Request) {
  const { session, error } = await requireRole(["guru"]);
  if (error || !session) return error;

  try {
    await connectDB();

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const courseClassId = (formData.get("courseClassId") as string | null)?.trim() || "";
    const quizId = (formData.get("quizId") as string | null)?.trim() || "";

    if (!file || typeof file === "string") {
      return NextResponse.json(
        { success: false, message: "Pilih file gambar terlebih dahulu." },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { success: false, message: "File gambar kosong." },
        { status: 400 }
      );
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return NextResponse.json(
        {
          success: false,
          message: "Ukuran gambar melebihi batas maksimum 5 MB.",
        },
        { status: 400 }
      );
    }

    const ext = path.extname(file.name || "").toLowerCase();
    const mime = (file.type || "").toLowerCase();
    if (!ALLOWED_IMAGE_EXTS.has(ext) || (mime && !ALLOWED_IMAGE_MIME_TYPES.has(mime))) {
      return NextResponse.json(
        {
          success: false,
          message: "Format gambar harus berupa PNG, JPG/JPEG, atau WebP.",
        },
        { status: 400 }
      );
    }

    // Verify Guru ownership of target class or quiz when supplied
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
      if (String(cls.teacherId) !== session.id) {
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
      if (String(quiz.teacherId) !== session.id) {
        return NextResponse.json(
          {
            success: false,
            message: "Akses ditolak: Anda tidak berhak mengubah gambar kuis guru lain.",
          },
          { status: 403 }
        );
      }
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const verifiedMime = detectImageMagicType(buffer);
    if (!verifiedMime) {
      return NextResponse.json(
        {
          success: false,
          message:
            "File tidak valid. Pastikan file benar-benar gambar PNG, JPG/JPEG, atau WebP.",
        },
        { status: 400 }
      );
    }

    const uploadResult = await uploadFile({
      buffer,
      filename: file.name || `soal_${Date.now()}.png`,
      folder: "quiz-images",
      mimeType: verifiedMime,
      userId: session.id,
    });

    if (uploadResult.provider === "cloudinary" && uploadResult.publicId) {
      try {
        await MediaAsset.findOneAndUpdate(
          { publicId: uploadResult.publicId },
          {
            publicId: uploadResult.publicId,
            secureUrl: uploadResult.url,
            resourceType: uploadResult.resourceType || "image",
            format: uploadResult.format,
            bytes: uploadResult.size,
            originalFilename: uploadResult.name,
            mimeType: verifiedMime,
            width: uploadResult.width,
            height: uploadResult.height,
            category: "quiz-images",
            folder: "learnix/quiz-images",
            entityType: "quiz-images",
            entityId: quizId || courseClassId || undefined,
            uploadedBy: session.id,
            provider: "cloudinary",
          },
          { upsert: true, new: true }
        );
      } catch {
        // non-fatal
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: "Gambar soal berhasil diunggah.",
        data: {
          url: uploadResult.url,
          name: uploadResult.name,
          size: uploadResult.size,
          type: uploadResult.type,
          provider: uploadResult.provider,
          publicId: uploadResult.publicId,
          width: uploadResult.width,
          height: uploadResult.height,
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal mengunggah gambar soal.";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

/**
 * DELETE /api/guru/quizzes/upload-image
 * Safely removes an uploaded quiz image ONLY if:
 * 1. The user is an authorized Guru.
 * 2. No other Guru's quiz references this image URL.
 * 3. No remaining quiz question in the database still references this image URL.
 */
export async function DELETE(req: Request) {
  const { session, error } = await requireRole(["guru"]);
  if (error || !session) return error;

  try {
    await connectDB();

    const body = await req.json().catch(() => ({}));
    const url = typeof body?.url === "string" ? body.url.trim() : "";

    if (!url || !isQuizImageStorageUrl(url)) {
      return NextResponse.json(
        { success: false, message: "URL gambar soal tidak valid." },
        { status: 400 }
      );
    }

    // Check if any OTHER teacher's quiz references this image
    const otherTeacherRef = await Quiz.findOne({
      "questions.imageUrl": url,
      teacherId: { $ne: session.id },
    })
      .select("_id")
      .lean();

    if (otherTeacherRef) {
      return NextResponse.json(
        {
          success: false,
          message: "Akses ditolak: Gambar ini dimiliki oleh kuis guru lain.",
        },
        { status: 403 }
      );
    }

    // Check if any saved question still references this image
    const anyRemainingRef = await Quiz.findOne({
      "questions.imageUrl": url,
    })
      .select("_id")
      .lean();

    if (anyRemainingRef) {
      return NextResponse.json({
        success: true,
        deleted: false,
        reason: "still_referenced",
      });
    }

    const deleted = await deleteStoredFile(url);
    if (deleted) {
      await MediaAsset.deleteMany({ secureUrl: url }).catch(() => {});
    }
    return NextResponse.json({
      success: true,
      deleted,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus gambar soal.";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
