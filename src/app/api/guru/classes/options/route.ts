import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { getTeacherAssignedSubjectsAndRombels } from "@/lib/teacher-subject-assignments";

export async function GET(req: Request) {
  const { session, error } = await requireRole(["guru", "kurikulum", "admin"]);
  if (error || !session) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const targetTeacherId =
      (session.role === "kurikulum" || session.role === "admin") &&
      searchParams.get("teacherId")
        ? String(searchParams.get("teacherId"))
        : session.id;

    const subjects = await getTeacherAssignedSubjectsAndRombels(targetTeacherId);

    return NextResponse.json({
      success: true,
      data: {
        teacherId: targetTeacherId,
        subjects,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal memuat daftar mata pelajaran dan rombel guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
