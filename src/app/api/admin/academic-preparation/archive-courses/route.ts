/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { AcademicYear, CourseClass } from "@/models";
import { formatAcademicYearLabel } from "@/lib/academic-year-pure";

export async function POST(req: NextRequest) {
  const { session, error } = await requireRole("admin");
  if (error || !session) return error;

  try {
    await connectDB();
    const body = await req.json();
    const { academicYearId } = body as { academicYearId?: string };

    if (!academicYearId) {
      return NextResponse.json(
        { success: false, message: "Tahun ajaran wajib dipilih." },
        { status: 400 }
      );
    }

    const ay = await AcademicYear.findById(academicYearId).lean<any>();
    if (!ay) {
      return NextResponse.json(
        { success: false, message: "Tahun ajaran tidak ditemukan." },
        { status: 404 }
      );
    }

    const ayLabel = formatAcademicYearLabel(ay);
    const now = new Date();

    const result = await CourseClass.updateMany(
      {
        $or: [{ academicYear: ayLabel }, { academicYear: ay.name }],
        isArchived: { $ne: true },
      },
      {
        $set: {
          isActive: false,
          isArchived: true,
          archivedAt: now,
          archivedBy: new mongoose.Types.ObjectId(session.id),
          archivedReason: `Arsip tahun ajaran ${ayLabel}`,
        },
      }
    );

    return NextResponse.json({
      success: true,
      message: `${result.modifiedCount} Kelas Mapel pada ${ayLabel} berhasil diarsipkan secara aman (seluruh materi, tugas, kuis, dan nilai tetap tersimpan).`,
      data: { archivedCount: result.modifiedCount },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal mengarsipkan Kelas Mapel tahun ajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
