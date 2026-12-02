import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { AcademicYear, SchoolSetting } from "@/models";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PUT(req: Request, context: RouteContext) {
  const { error } = await requireRole("kurikulum");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();
    const body = await req.json();

    const { name, semester, startDate, endDate } = body;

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

    const updated = await AcademicYear.findByIdAndUpdate(
      id,
      {
        name: cleanName,
        semester,
        startDate: startDate ? new Date(startDate) : undefined,
        endDate: endDate ? new Date(endDate) : undefined,
      },
      { new: true, runValidators: true }
    );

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
  const { error } = await requireRole("kurikulum");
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
          message:
            "Tahun ajaran aktif tidak dapat dihapus. Aktifkan tahun ajaran lain terlebih dahulu.",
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
