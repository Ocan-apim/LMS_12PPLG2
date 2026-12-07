import { NextResponse } from "next/server";
import { requireRole } from "@/lib/session";
import { connectDB } from "@/lib/mongodb";
import { MediaAsset } from "@/models";
import {
  getCloudinaryCredentials,
  resolveUploadCategory,
} from "@/lib/cloudinary";
import type { MediaResourceType } from "@/models/MediaAsset";

function formatBytes(bytes: number, decimals = 1) {
  if (!bytes || bytes <= 0) return "0 Bytes";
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
    const body = await req.json().catch(() => ({}));
    const publicId =
      typeof body?.publicId === "string" ? body.publicId.trim() : "";
    const secureUrl =
      typeof body?.secureUrl === "string" ? body.secureUrl.trim() : "";
    const resourceTypeRaw =
      typeof body?.resourceType === "string" ? body.resourceType.trim() : "image";
    const format =
      typeof body?.format === "string" ? body.format.trim() : undefined;
    const bytes = typeof body?.bytes === "number" ? body.bytes : Number(body?.bytes || 0);
    const originalFilename =
      typeof body?.originalFilename === "string"
        ? body.originalFilename.trim()
        : "file";
    const mimeType =
      typeof body?.mimeType === "string"
        ? body.mimeType.trim()
        : "application/octet-stream";
    const width = typeof body?.width === "number" ? body.width : undefined;
    const height = typeof body?.height === "number" ? body.height : undefined;
    const duration =
      typeof body?.duration === "number" ? body.duration : undefined;
    const entityId =
      typeof body?.entityId === "string" ? body.entityId.trim() : undefined;

    const { category, folder } = resolveUploadCategory(
      typeof body?.category === "string" ? body.category : body?.entityType
    );

    if (!publicId || !secureUrl) {
      return NextResponse.json(
        { success: false, message: "Metadata Cloudinary tidak lengkap." },
        { status: 400 }
      );
    }

    // Validate that secureUrl belongs to our configured Cloudinary cloud
    const creds = getCloudinaryCredentials();
    if (!creds) {
      return NextResponse.json(
        { success: false, message: "Cloudinary belum dikonfigurasi." },
        { status: 500 }
      );
    }

    const expectedPrefix = `https://res.cloudinary.com/${creds.cloudName}/`;
    if (!secureUrl.startsWith(expectedPrefix) || !publicId.startsWith(`${folder}/`)) {
      return NextResponse.json(
        { success: false, message: "URL atau folder Cloudinary tidak valid." },
        { status: 400 }
      );
    }

    const resourceType: MediaResourceType =
      resourceTypeRaw === "video"
        ? "video"
        : resourceTypeRaw === "raw"
          ? "raw"
          : "image";

    await connectDB();

    const asset = await MediaAsset.findOneAndUpdate(
      { publicId },
      {
        publicId,
        secureUrl,
        resourceType,
        format,
        bytes,
        originalFilename,
        mimeType,
        width,
        height,
        duration,
        category,
        folder,
        entityType: category,
        entityId,
        uploadedBy: session.id,
        provider: "cloudinary",
      },
      { upsert: true, new: true }
    );

    return NextResponse.json(
      {
        success: true,
        message: "Media berhasil didaftarkan.",
        data: {
          mediaId: String(asset._id),
          publicId: asset.publicId,
          url: asset.secureUrl,
          secureUrl: asset.secureUrl,
          resourceType: asset.resourceType,
          format: asset.format,
          bytes: asset.bytes,
          size: formatBytes(asset.bytes),
          name: asset.originalFilename,
          type: asset.mimeType || mimeType,
          width: asset.width,
          height: asset.height,
          duration: asset.duration,
          provider: "cloudinary",
          entityType: category,
          entityId,
          uploadedAt: asset.createdAt?.toISOString() || new Date().toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal mendaftarkan metadata media.";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
