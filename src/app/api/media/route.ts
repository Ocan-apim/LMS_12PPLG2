import { NextResponse } from "next/server";
import { requireRole } from "@/lib/session";
import { connectDB } from "@/lib/mongodb";
import { safeDeleteMediaAsset } from "@/lib/media-lifecycle";
import type { MediaResourceType } from "@/models/MediaAsset";

export async function DELETE(req: Request) {
  const { session, error } = await requireRole([
    "guru",
    "admin",
    "siswa",
    "kurikulum",
    "kepsek",
  ]);
  if (error || !session) return error;

  try {
    await connectDB();

    const body = await req.json().catch(() => ({}));
    const mediaId =
      typeof body?.mediaId === "string" ? body.mediaId.trim() : undefined;
    const publicId =
      typeof body?.publicId === "string" ? body.publicId.trim() : undefined;
    const url = typeof body?.url === "string" ? body.url.trim() : undefined;
    const resourceType =
      body?.resourceType === "video" ||
      body?.resourceType === "raw" ||
      body?.resourceType === "image"
        ? (body.resourceType as MediaResourceType)
        : undefined;

    if (!mediaId && !publicId && !url) {
      return NextResponse.json(
        { success: false, message: "Identitas media wajib disertakan." },
        { status: 400 }
      );
    }

    const result = await safeDeleteMediaAsset({
      mediaId,
      publicId,
      url,
      resourceType,
      requesterId: session.id,
      requesterRole: session.role,
    });

    if (result.reason === "forbidden") {
      return NextResponse.json(
        {
          success: false,
          message: "Akses ditolak: Anda tidak berhak menghapus media ini.",
        },
        { status: 403 }
      );
    }

    if (result.reason === "not_found") {
      return NextResponse.json(
        { success: false, message: "Media tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      deleted: result.deleted,
      reason: result.reason,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus media.";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
