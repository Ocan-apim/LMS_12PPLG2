/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  AcademicYear,
  ClassModel,
  FinalGrade,
  RaporRecord,
  User,
} from "@/models";
import { parseAcademicYearAndSemester } from "@/lib/rapor-pure";
import { getActiveAcademicPeriod } from "@/lib/rapor-weights";

function roundTwo(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export async function GET(req: NextRequest) {
  const { session, error } = await requireRole("kepsek");
  if (error || !session) return error;

  try {
    await connectDB();

    const { searchParams } = new URL(req.url);
    const ayParam = searchParams.get("academicYear");
    const semParam = searchParams.get("semester");

    const activePeriod = await getActiveAcademicPeriod();
    const period = ayParam
      ? parseAcademicYearAndSemester(ayParam, semParam)
      : {
          academicYear: activePeriod.academicYear,
          semester:
            semParam === "Ganjil" || semParam === "Genap"
              ? semParam
              : activePeriod.semester,
        };

    const [
      academicYears,
      activeTeachersCount,
      activeStudentsCount,
      activeRombels,
      raporRecords,
    ] = await Promise.all([
      AcademicYear.find({})
        .select("name semester isActive")
        .sort({ isActive: -1, name: -1 })
        .lean(),
      User.countDocuments({ role: "guru", isActive: { $ne: false } }),
      User.countDocuments({ role: "siswa", isActive: { $ne: false } }),
      ClassModel.find({ isActive: true })
        .select("_id name grade academicYear")
        .lean<any[]>(),
      RaporRecord.find({
        academicYear: period.academicYear,
        semester: period.semester,
      })
        .select("rombelId studentId finalGrade")
        .lean<any[]>(),
    ]);

    const rombelById = new Map<string, any>();
    const periodRombels = activeRombels.filter((r) => {
      if (!r.academicYear) return true;
      return String(r.academicYear).includes(period.academicYear);
    });
    for (const r of activeRombels) {
      rombelById.set(String(r._id), r);
    }

    let gradeSource: "rapor" | "final_grade" | "none" = "none";
    const gradeEntries: Array<{ gradeLevel: string; score: number }> = [];

    if (raporRecords.length > 0) {
      gradeSource = "rapor";
      for (const rec of raporRecords) {
        if (
          typeof rec.finalGrade === "number" &&
          Number.isFinite(rec.finalGrade)
        ) {
          const rombel = rombelById.get(String(rec.rombelId));
          const level = rombel?.grade ? String(rombel.grade) : "";
          gradeEntries.push({ gradeLevel: level, score: rec.finalGrade });
        }
      }
    } else {
      // Fallback to FinalGrade records matching the academic period if Rapor imports haven't been run yet
      const finalGrades = await FinalGrade.find({
        academicYear: { $regex: period.academicYear, $options: "i" },
      })
        .populate({
          path: "courseClassId",
          select: "classRombelId academicYear",
        })
        .select("finalGrade courseClassId")
        .lean<any[]>();

      const matchingFg = finalGrades.filter((fg) => {
        const ayStr = String(fg.courseClassId?.academicYear || "");
        if (!ayStr) return true;
        const parsed = parseAcademicYearAndSemester(ayStr);
        return (
          parsed.academicYear === period.academicYear &&
          parsed.semester === period.semester
        );
      });

      if (matchingFg.length > 0) {
        gradeSource = "final_grade";
        for (const fg of matchingFg) {
          if (
            typeof fg.finalGrade === "number" &&
            Number.isFinite(fg.finalGrade)
          ) {
            const rId = fg.courseClassId?.classRombelId
              ? String(fg.courseClassId.classRombelId)
              : "";
            const rombel = rId ? rombelById.get(rId) : null;
            const level = rombel?.grade ? String(rombel.grade) : "";
            gradeEntries.push({ gradeLevel: level, score: fg.finalGrade });
          }
        }
      }
    }

    const overallAverage =
      gradeEntries.length > 0
        ? roundTwo(
            gradeEntries.reduce((acc, g) => acc + g.score, 0) /
              gradeEntries.length
          )
        : null;

    const levels: Array<{ grade: "10" | "11" | "12"; label: string }> = [
      { grade: "10", label: "Kelas X" },
      { grade: "11", label: "Kelas XI" },
      { grade: "12", label: "Kelas XII" },
    ];

    const gradePerformanceByLevel = levels.map((lvl) => {
      const matching = gradeEntries.filter((g) => g.gradeLevel === lvl.grade);
      return {
        grade: lvl.grade,
        label: lvl.label,
        averageScore:
          matching.length > 0
            ? roundTwo(
                matching.reduce((acc, g) => acc + g.score, 0) / matching.length
              )
            : null,
        recordCount: matching.length,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        period,
        academicYears,
        gradeSource,
        stats: {
          activeTeachers: activeTeachersCount,
          activeStudents: activeStudentsCount,
          activeClasses: periodRombels.length,
          overallAverage,
          gradedRecordCount: gradeEntries.length,
        },
        gradePerformanceByLevel,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat dashboard Kepsek";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
