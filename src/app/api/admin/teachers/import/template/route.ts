import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { buildTeacherImportTemplateWorkbook } from "@/lib/admin-excel";
import { ClassModel, Subject } from "@/models";

export async function GET() {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();

    const [subjects, rombels] = await Promise.all([
      Subject.find({ isActive: true })
        .select("name code category")
        .sort({ name: 1 })
        .lean() as unknown as Promise<
        Array<{ name: string; code?: string; category?: string }>
      >,
      ClassModel.find({ isActive: true })
        .populate("homeroomTeacherId", "name")
        .select("name grade homeroomTeacherId")
        .sort({ grade: 1, name: 1 })
        .lean() as unknown as Promise<
        Array<{
          name: string;
          grade?: string;
          homeroomTeacherId?: { name?: string } | null;
        }>
      >,
    ]);

    const buffer = buildTeacherImportTemplateWorkbook({
      subjects: subjects.map((s) => ({
        name: s.name,
        code: s.code,
        category: s.category,
      })),
      rombels: rombels.map((r) => ({
        name: r.name,
        grade: r.grade,
        homeroomTeacherName: r.homeroomTeacherId?.name || null,
      })),
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="template_impor_guru_learnix.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal membuat template impor guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
