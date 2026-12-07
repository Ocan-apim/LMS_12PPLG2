import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { buildAdminStudentsExportWorkbook } from "@/lib/admin-excel";
import { User } from "@/models";

export async function GET() {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();

    const students = (await User.find({ role: "siswa", isActive: true })
      .populate("classId", "name grade")
      .populate("departmentId", "name code")
      .select(
        "name gender birthPlace birthDate address nisn nis classId departmentId email academicYear"
      )
      .sort({ name: 1 })
      .lean()) as unknown as Array<{
      name?: string;
      gender?: string;
      birthPlace?: string;
      birthDate?: Date | string;
      address?: string;
      alamat?: string;
      nisn?: string;
      nis?: string;
      classId?: { name?: string } | null;
      departmentId?: { name?: string; code?: string } | null;
      email?: string;
      academicYear?: string;
    }>;

    const buffer = buildAdminStudentsExportWorkbook(
      students.map((st) => ({
        name: st.name,
        gender: st.gender,
        birthPlace: st.birthPlace,
        birthDate: st.birthDate,
        address: st.address || st.alamat || null,
        nisn: st.nisn,
        nis: st.nis,
        className: st.classId?.name || null,
        departmentLabel: st.departmentId
          ? st.departmentId.code || st.departmentId.name || null
          : null,
        email: st.email || null,
        academicYear: st.academicYear || null,
      }))
    );

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="Data_Siswa.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal mengekspor data siswa";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
