import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { rejectForeignRombelParam, requireWaliKelas } from "@/lib/wali-kelas";
import { getWaliKelasAcademicDataset } from "@/lib/wali-kelas-academic";

export async function GET(req: NextRequest) {
  const { homeroomClass, error } = await requireWaliKelas();
  if (error || !homeroomClass) return error;

  const foreignParamError = rejectForeignRombelParam(req, homeroomClass);
  if (foreignParamError) return foreignParamError;

  try {
    const { searchParams } = new URL(req.url);
    const studentIdParam = searchParams.get("studentId");
    const subjectIdParam = searchParams.get("subjectId");

    if (
      studentIdParam &&
      studentIdParam !== "all" &&
      !mongoose.Types.ObjectId.isValid(studentIdParam)
    ) {
      return NextResponse.json(
        { success: false, message: "studentId tidak valid." },
        { status: 400 }
      );
    }

    const fullDataset = await getWaliKelasAcademicDataset(homeroomClass, {
      academicYear: searchParams.get("academicYear"),
      semester: searchParams.get("semester"),
    });

    if (
      studentIdParam &&
      studentIdParam !== "all" &&
      !fullDataset.students.some((s) => s.studentId === studentIdParam)
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Akses ditolak: siswa tidak terdaftar di rombel perwalian Anda.",
        },
        { status: 403 }
      );
    }

    const validSubjectId =
      subjectIdParam && subjectIdParam !== "all" ? subjectIdParam : null;

    if (
      validSubjectId &&
      !fullDataset.subjects.some((s) => s.subjectId === validSubjectId)
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Akses ditolak: mata pelajaran tidak termasuk dalam rombel perwalian Anda.",
        },
        { status: 403 }
      );
    }

    const filteredStudents = fullDataset.students
      .filter(
        (s) =>
          !studentIdParam ||
          studentIdParam === "all" ||
          s.studentId === studentIdParam
      )
      .map((s) => ({
        ...s,
        subjects: validSubjectId
          ? s.subjects.filter((sub) => sub.subjectId === validSubjectId)
          : s.subjects,
      }));

    const studentOptions = fullDataset.students.map((s) => ({
      studentId: s.studentId,
      name: s.name,
      nis: s.nis,
    }));

    return NextResponse.json({
      success: true,
      data: {
        homeroomClass: fullDataset.homeroomClass,
        appliedFilters: {
          ...fullDataset.appliedFilters,
          subjectId: validSubjectId,
          studentId:
            studentIdParam && studentIdParam !== "all" ? studentIdParam : null,
        },
        availableAcademicYears: fullDataset.availableAcademicYears,
        availableSemesters: fullDataset.availableSemesters,
        availablePeriods: fullDataset.availablePeriods,
        activePeriod: fullDataset.activePeriod,
        subjects: fullDataset.subjects,
        studentOptions,
        students: filteredStudents,
        gradingPolicy: fullDataset.gradingPolicy,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat nilai akademik rombel";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
