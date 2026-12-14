import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  isSpecialSubjectCategory,
  normalizeSubjectCategory,
  parseApplicableGrades,
} from "@/lib/subject-classification";
import { Subject, User } from "@/models";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_req: Request, context: RouteContext) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const subject = await Subject.findById(id)
      .populate("departmentId", "name code")
      .populate("teacherIds", "name email nip kodeGuru degree");

    if (!subject) {
      return NextResponse.json({ success: false, message: "Mata pelajaran tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: subject });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PUT(req: Request, context: RouteContext) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();
    const body = await req.json();

    const {
      name,
      code,
      category,
      departmentId,
      applicableGrades,
      grade,
      description,
      isActive,
    } = body;

    const normalizedCategory =
      category !== undefined ? normalizeSubjectCategory(category) : undefined;

    if (
      normalizedCategory &&
      isSpecialSubjectCategory(normalizedCategory) &&
      !departmentId
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Jurusan wajib dipilih untuk mata pelajaran Khusus Jurusan",
        },
        { status: 400 }
      );
    }

    let resolvedApplicableGrades: number[] | undefined;
    let resolvedLegacyGrade: string | undefined = grade;
    if (applicableGrades !== undefined) {
      const parsed = parseApplicableGrades(applicableGrades);
      if (parsed.error) {
        return NextResponse.json(
          { success: false, message: parsed.error },
          { status: 400 }
        );
      }
      resolvedApplicableGrades = parsed.grades;
      resolvedLegacyGrade =
        parsed.grades.length === 3 ? "Semua" : parsed.grades.join(",");
    }

    const updatePayload: Record<string, unknown> = {
      isActive: isActive !== undefined ? isActive : true,
    };
    if (name !== undefined) updatePayload.name = name.trim();
    if (code !== undefined) updatePayload.code = code.toUpperCase().trim();
    if (normalizedCategory !== undefined) {
      updatePayload.category = normalizedCategory;
      updatePayload.departmentId =
        isSpecialSubjectCategory(normalizedCategory) && departmentId
          ? departmentId
          : null;
    }
    if (resolvedApplicableGrades !== undefined) {
      updatePayload.applicableGrades = resolvedApplicableGrades;
    }
    if (resolvedLegacyGrade !== undefined) {
      updatePayload.grade = resolvedLegacyGrade;
    }
    if (description !== undefined) {
      updatePayload.description = description;
    }

    const updated = await Subject.findByIdAndUpdate(
      id,
      updatePayload,
      { new: true, runValidators: true }
    )
      .populate("departmentId", "name code")
      .populate("teacherIds", "name email nip kodeGuru degree");

    if (!updated) {
      return NextResponse.json({ success: false, message: "Mata pelajaran tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memperbarui mata pelajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    // Pull from teachers
    await User.updateMany({ subjects: id }, { $pull: { subjects: id } });
    await Subject.findByIdAndDelete(id);

    return NextResponse.json({ success: true, message: "Mata pelajaran berhasil dihapus" });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal menghapus mata pelajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
