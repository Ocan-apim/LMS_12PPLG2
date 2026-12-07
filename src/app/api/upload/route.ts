import { NextResponse } from "next/server";
import { requireRole } from "@/lib/session";
import { uploadFile } from "@/lib/storage";
import { connectDB } from "@/lib/mongodb";
import { MediaAsset } from "@/models";
import {
  resolveUploadCategory,
  validateUploadFileDescriptor,
} from "@/lib/cloudinary";

function formatBytes(bytes: number, decimals = 1) {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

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
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const entityType = (formData.get("entityType") as string) || "general";
    const entityId = (formData.get("entityId") as string) || undefined;

    if (!file || typeof file === "string") {
      return NextResponse.json(
        { success: false, message: "File wajib diunggah" },
        { status: 400 }
      );
    }

    const { category, folder } = resolveUploadCategory(entityType);

    if (
      ["kurikulum", "kepsek"].includes(session.role) &&
      category !== "profiles"
    ) {
      return NextResponse.json(
        { success: false, message: "Akses ditolak untuk kategori unggahan ini" },
        { status: 403 }
      );
    }

    if (
      session.role === "siswa" &&
      !["submissions", "profiles", "general"].includes(category)
    ) {
      return NextResponse.json(
        { success: false, message: "Akses ditolak untuk kategori unggahan ini" },
        { status: 403 }
      );
    }

    const mimeType = file.type || "application/octet-stream";
    const validation = validateUploadFileDescriptor({
      filename: file.name,
      mimeType,
      size: file.size,
      category,
    });
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, message: validation.message },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    // Upload via persistent storage adapter (Cloudinary / Supabase or local fallback)
    const uploadResult = await uploadFile({
      buffer,
      filename: file.name,
      folder: category,
      mimeType,
      userId: session.id,
    });

    if (uploadResult.provider === "cloudinary" && uploadResult.publicId) {
      try {
        await connectDB();
        await MediaAsset.findOneAndUpdate(
          { publicId: uploadResult.publicId },
          {
            publicId: uploadResult.publicId,
            secureUrl: uploadResult.url,
            resourceType: uploadResult.resourceType || validation.resourceType,
            format: uploadResult.format,
            bytes: uploadResult.size || file.size,
            originalFilename: file.name,
            mimeType,
            width: uploadResult.width,
            height: uploadResult.height,
            duration: uploadResult.duration,
            category,
            folder,
            entityType: category,
            entityId,
            uploadedBy: session.id,
            provider: "cloudinary",
          },
          { upsert: true, new: true }
        );
      } catch {
        // Non-fatal metadata tracking error
      }
    }

    const formattedSize = formatBytes(uploadResult.size || file.size);

    return NextResponse.json(
      {
        success: true,
        message: "File berhasil diunggah",
        data: {
          name: uploadResult.name || file.name,
          url: uploadResult.url,
          type: uploadResult.type || mimeType,
          size: formattedSize,
          bytes: uploadResult.size || file.size,
          publicId: uploadResult.publicId,
          resourceType: uploadResult.resourceType || validation.resourceType,
          format: uploadResult.format,
          width: uploadResult.width,
          height: uploadResult.height,
          duration: uploadResult.duration,
          entityType: category,
          entityId,
          provider: uploadResult.provider,
          uploadedAt: new Date().toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal mengunggah file";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
