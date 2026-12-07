import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { rejectForeignRombelParam, requireWaliKelas } from "@/lib/wali-kelas";
import { getWaliKelasAcademicDataset } from "@/lib/wali-kelas-academic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ studentId: string }> }
) {
  const { homeroomClass, error } = await requireWaliKelas();
  if (error || !homeroomClass) return error;

  const foreignParamError = rejectForeignRombelParam(req, homeroomClass);
  if (foreignParamError) return foreignParamError;

  try {
    const { studentId } = await context.params;
    if (!studentId || !mongoose.Types.ObjectId.isValid(studentId)) {
      return NextResponse.json(
        { success: false, message: "ID siswa tidak valid." },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(req.url);
    const dataset = await getWaliKelasAcademicDataset(homeroomClass, {
      academicYear: searchParams.get("academicYear"),
      semester: searchParams.get("semester"),
    });

    const student = dataset.students.find((s) => s.studentId === studentId);
    if (!student) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Akses ditolak: siswa tidak terdaftar di rombel perwalian Anda.",
        },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        homeroomClass: dataset.homeroomClass,
        appliedFilters: dataset.appliedFilters,
        availableAcademicYears: dataset.availableAcademicYears,
        availableSemesters: dataset.availableSemesters,
        student,
        gradingPolicy: dataset.gradingPolicy,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat detail akademik siswa";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
