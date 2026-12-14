/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  AcademicYear,
  ClassModel,
  FinalGrade,
  RaporRecord,
  Subject,
} from "@/models";
import { parseAcademicYearAndSemester } from "@/lib/rapor-pure";
import { getActiveAcademicPeriod } from "@/lib/rapor-weights";
import {
  computeSubjectAveragesFromGrades,
  computeTopRombelRankings,
  type RombelGradeInput,
  type SubjectGradeInput,
} from "@/lib/kepsek-analytics";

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

    const [academicYears, allSubjects, allRombels, raporRecords] =
      await Promise.all([
        AcademicYear.find({})
          .select("name semester isActive")
          .sort({ isActive: -1, name: -1 })
          .lean(),
        Subject.find({ isActive: { $ne: false } })
          .select("_id name code")
          .lean<any[]>(),
        ClassModel.find({ isActive: true })
          .populate("departmentId", "name code")
          .select("_id name grade departmentId")
          .lean<any[]>(),
        RaporRecord.find({
          academicYear: period.academicYear,
          semester: period.semester,
        })
          .select("rombelId subjectId studentId finalGrade")
          .lean<any[]>(),
      ]);

    const subjectById = new Map<string, any>();
    for (const s of allSubjects) {
      subjectById.set(String(s._id), s);
    }
    const rombelById = new Map<string, any>();
    for (const r of allRombels) {
      rombelById.set(String(r._id), r);
    }

    const subjectInputs: SubjectGradeInput[] = [];
    const rombelInputs: RombelGradeInput[] = [];
    let gradeSource: "rapor" | "final_grade" | "none" = "none";

    if (raporRecords.length > 0) {
      gradeSource = "rapor";
      for (const rec of raporRecords) {
        const sId = String(rec.subjectId);
        const rId = String(rec.rombelId);
        const subj = subjectById.get(sId);
        const rombel = rombelById.get(rId);

        subjectInputs.push({
          subjectId: sId,
          subjectName: subj?.name || "Mata Pelajaran",
          subjectCode: subj?.code || "",
          rombelId: rId,
          studentId: String(rec.studentId),
          finalGrade: rec.finalGrade,
        });

        if (rombel) {
          rombelInputs.push({
            rombelId: rId,
            rombelName: rombel.name,
            grade: rombel.grade,
            departmentName:
              rombel.departmentId?.name || rombel.departmentId?.code || "-",
            studentId: String(rec.studentId),
            subjectId: sId,
            finalGrade: rec.finalGrade,
          });
        }
      }
    } else {
      const finalGrades = await FinalGrade.find({
        academicYear: { $regex: period.academicYear, $options: "i" },
      })
        .populate({
          path: "courseClassId",
          select: "subjectId classRombelId academicYear",
        })
        .select("studentId finalGrade courseClassId")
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
          const sId = fg.courseClassId?.subjectId
            ? String(fg.courseClassId.subjectId)
            : "";
          const rId = fg.courseClassId?.classRombelId
            ? String(fg.courseClassId.classRombelId)
            : "";
          if (!sId) continue;

          const subj = subjectById.get(sId);
          const rombel = rId ? rombelById.get(rId) : null;

          subjectInputs.push({
            subjectId: sId,
            subjectName: subj?.name || "Mata Pelajaran",
            subjectCode: subj?.code || "",
            rombelId: rId || undefined,
            studentId: String(fg.studentId),
            finalGrade: fg.finalGrade,
          });

          if (rombel) {
            rombelInputs.push({
              rombelId: rId,
              rombelName: rombel.name,
              grade: rombel.grade,
              departmentName:
                rombel.departmentId?.name || rombel.departmentId?.code || "-",
              studentId: String(fg.studentId),
              subjectId: sId,
              finalGrade: fg.finalGrade,
            });
          }
        }
      }
    }

    const subjectAverages = computeSubjectAveragesFromGrades(
      subjectInputs,
      allSubjects.map((s) => ({
        _id: String(s._id),
        name: s.name,
        code: s.code,
      }))
    );

    const topClasses = computeTopRombelRankings(rombelInputs, 5);

    return NextResponse.json({
      success: true,
      data: {
        period,
        academicYears,
        gradeSource,
        subjectAverages,
        topClasses,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat ringkasan akademik";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
