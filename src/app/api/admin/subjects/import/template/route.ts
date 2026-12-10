import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { buildSubjectImportTemplateWorkbook } from "@/lib/subject-import";
import { Department } from "@/models";

export async function GET() {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();

    const departments = (await Department.find({ isActive: true })
      .select("code")
      .sort({ code: 1 })
      .lean()) as unknown as Array<{ code: string }>;

    const buffer = buildSubjectImportTemplateWorkbook({
      departments: departments.map((d) => ({ code: d.code })),
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="template_impor_mapel_learnix.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal membuat template impor mata pelajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
