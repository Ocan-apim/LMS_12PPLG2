import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  AcademicYear,
  HomeroomAssignment,
  SchoolSetting,
  StudentEnrollment,
} from "@/models";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PUT(req: Request, context: RouteContext) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();
    const body = await req.json();

    const { name, semester, status, startDate, endDate } = body;

    if (!name || !semester) {
      return NextResponse.json(
        {
          success: false,
          message: "Nama tahun ajaran dan semester wajib diisi",
        },
        { status: 400 }
      );
    }

    const cleanName = String(name).trim();
    if (!/^\d{4}\/\d{4}$/.test(cleanName)) {
      return NextResponse.json(
        {
          success: false,
          message: "Format tahun ajaran harus YYYY/YYYY (contoh: 2026/2027)",
        },
        { status: 400 }
      );
    }

    const duplicate = await AcademicYear.findOne({
      _id: { $ne: id },
      name: cleanName,
      semester,
    }).lean();
    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          message: `Tahun ajaran ${cleanName} (${semester}) sudah terdaftar`,
        },
        { status: 409 }
      );
    }

    const existingDoc = await AcademicYear.findById(id).lean<{
      isActive?: boolean;
      status?: string;
    } | null>();
    if (!existingDoc) {
      return NextResponse.json(
        { success: false, message: "Tahun ajaran tidak ditemukan" },
        { status: 404 }
      );
    }

    const updatePayload: Record<string, unknown> = {
      name: cleanName,
      semester,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
    };

    if (!existingDoc.isActive && (status === "Persiapan" || status === "Arsip")) {
      updatePayload.status = status;
      updatePayload.archivedAt = status === "Arsip" ? new Date() : null;
    }

    const updated = await AcademicYear.findByIdAndUpdate(id, updatePayload, {
      new: true,
      runValidators: true,
    });

    if (!updated) {
      return NextResponse.json(
        { success: false, message: "Tahun ajaran tidak ditemukan" },
        { status: 404 }
      );
    }

    if (updated.isActive) {
      await SchoolSetting.findOneAndUpdate(
        {},
        { currentAcademicYear: `${updated.name} - ${updated.semester}` },
        { upsert: true }
      );
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui tahun ajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const year = await AcademicYear.findById(id);
    if (!year) {
      return NextResponse.json(
        { success: false, message: "Tahun ajaran tidak ditemukan" },
        { status: 404 }
      );
    }

    if (year.isActive) {
      return NextResponse.json(
        {
          success: false,
          message: "Tahun ajaran yang sedang aktif tidak dapat dihapus",
        },
        { status: 400 }
      );
    }

    const [hasEnrollments, hasHomerooms] = await Promise.all([
      StudentEnrollment.exists({ academicYearId: id }),
      HomeroomAssignment.exists({ academicYearId: id }),
    ]);

    if (hasEnrollments || hasHomerooms) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Tahun ajaran ini sudah memiliki riwayat penempatan siswa atau Wali Kelas sehingga tidak dapat dihapus. Ubah statusnya menjadi Arsip.",
        },
        { status: 400 }
      );
    }

    await AcademicYear.findByIdAndDelete(id);

    return NextResponse.json({
      success: true,
      message: "Tahun ajaran berhasil dihapus",
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus tahun ajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
