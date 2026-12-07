import { NextRequest, NextResponse } from "next/server";
import { rejectForeignRombelParam, requireWaliKelas } from "@/lib/wali-kelas";
import { getWaliKelasAcademicDataset } from "@/lib/wali-kelas-academic";

export async function GET(req: NextRequest) {
  const { homeroomClass, error } = await requireWaliKelas();
  if (error || !homeroomClass) return error;

  const foreignParamError = rejectForeignRombelParam(req, homeroomClass);
  if (foreignParamError) return foreignParamError;

  try {
    const { searchParams } = new URL(req.url);
    const dataset = await getWaliKelasAcademicDataset(homeroomClass, {
      academicYear: searchParams.get("academicYear"),
      semester: searchParams.get("semester"),
    });

    return NextResponse.json({
      success: true,
      data: {
        homeroomClass: dataset.homeroomClass,
        appliedFilters: dataset.appliedFilters,
        availableAcademicYears: dataset.availableAcademicYears,
        availableSemesters: dataset.availableSemesters,
        availablePeriods: dataset.availablePeriods,
        activePeriod: dataset.activePeriod,
        students: dataset.students,
        totalSubjects: dataset.subjects.length,
        gradingPolicy: dataset.gradingPolicy,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat data siswa rombel";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
