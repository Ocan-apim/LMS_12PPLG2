/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { rejectForeignRombelParam, requireWaliKelas } from "@/lib/wali-kelas";
import {
  AcademicYear,
  CourseClass,
  RaporImportBatch,
  RaporRecord,
} from "@/models";
import { parseAcademicYearAndSemester } from "@/lib/rapor-pure";
import {
  getActiveAcademicPeriod,
  getRaporWeightsForPeriod,
} from "@/lib/rapor-weights";

export async function GET(req: NextRequest) {
  const { session, homeroomClass, error } = await requireWaliKelas();
  if (error || !session || !homeroomClass) return error;

  const foreignErr = rejectForeignRombelParam(req, homeroomClass);
  if (foreignErr) return foreignErr;

  try {
    await connectDB();

    const { searchParams } = new URL(req.url);
    const ayParam = searchParams.get("academicYear");
    const semParam = searchParams.get("semester");
    const subjectIdParam = searchParams.get("subjectId");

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

    const [weights, academicYears, courseClasses, raporRecords, importHistory] =
      await Promise.all([
        getRaporWeightsForPeriod(period.academicYear, period.semester),
        AcademicYear.find({})
          .select("name semester isActive")
          .sort({ isActive: -1, name: -1 })
          .lean(),
        CourseClass.find({
          isActive: true,
          isArchived: { $ne: true },
          $or: [
            { classRombelId: homeroomClass.id },
            { assignedRombelIds: homeroomClass.id },
          ],
        })
          .populate("subjectId", "name code")
          .populate("teacherId", "name nip")
          .lean(),
        RaporRecord.find({
          rombelId: homeroomClass.id,
          academicYear: period.academicYear,
          semester: period.semester,
        })
          .populate("studentId", "name nis nisn")
          .lean(),
        RaporImportBatch.find({
          rombelId: homeroomClass.id,
          academicYear: period.academicYear,
          semester: period.semester,
        })
          .populate("subjectId", "name code")
          .populate("teacherId", "name")
          .populate("importedBy", "name")
          .sort({ importedAt: -1 })
          .limit(30)
          .lean(),
      ]);

    // Group imported records by subjectId
    const recordsBySubject = new Map<string, any[]>();
    for (const rec of raporRecords as any[]) {
      const sId = String(rec.subjectId);
      if (!recordsBySubject.has(sId)) recordsBySubject.set(sId, []);
      recordsBySubject.get(sId)!.push(rec);
    }

    const latestBatchBySubject = new Map<string, any>();
    for (const batch of importHistory as any[]) {
      if (batch.status === "confirmed") {
        const sId = String(batch.subjectId?._id || batch.subjectId);
        if (!latestBatchBySubject.has(sId)) {
          latestBatchBySubject.set(sId, batch);
        }
      }
    }

    // Deduplicate subjects belonging to this rombel
    const subjectMap = new Map<string, any>();
    for (const cc of courseClasses as any[]) {
      if (!cc.subjectId) continue;
      const sId = String(cc.subjectId._id || cc.subjectId);
      if (subjectMap.has(sId)) continue;

      const recs = recordsBySubject.get(sId) || [];
      const batch = latestBatchBySubject.get(sId);
      const avg =
        recs.length > 0
          ? Math.round(
              (recs.reduce((acc, r) => acc + Number(r.finalGrade || 0), 0) /
                recs.length +
                Number.EPSILON) *
                100
            ) / 100
          : null;

      subjectMap.set(sId, {
        subjectId: sId,
        subjectName: cc.subjectId.name || cc.name,
        subjectCode: cc.subjectId.code || "",
        courseClassId: String(cc._id),
        courseClassName: cc.name,
        teacherId: cc.teacherId?._id ? String(cc.teacherId._id) : "",
        teacherName: cc.teacherId?.name || "Guru Pengampu",
        importStatus: recs.length > 0 ? "imported" : "not_imported",
        importedStudentCount: recs.length,
        averageFinalGrade: avg,
        lastImportAt: batch?.importedAt || recs[0]?.importedAt || null,
        lastFileName: batch?.fileName || null,
      });
    }

    const subjects = Array.from(subjectMap.values()).sort((a, b) =>
      a.subjectName.localeCompare(b.subjectName, "id")
    );

    const selectedSubjectRecords = subjectIdParam
      ? (recordsBySubject.get(subjectIdParam) || []).map((r: any) => ({
          studentId: String(r.studentId?._id || r.studentId),
          studentName: r.studentId?.name || "Siswa",
          nis: r.studentId?.nis || "-",
          nisn: r.studentId?.nisn || "-",
          tugasAverage: r.tugasAverage,
          kuisAverage: r.kuisAverage,
          ujianAverage: r.ujianAverage,
          finalGrade: r.finalGrade,
          gradeLetter: r.gradeLetter,
          classification: r.classification,
          weightsSnapshot: r.weightsSnapshot,
          importedAt: r.importedAt,
        }))
      : [];

    return NextResponse.json({
      success: true,
      data: {
        homeroomClass,
        period,
        academicYears,
        weights: {
          tugasWeight: weights.tugasWeight,
          kuisWeight: weights.kuisWeight,
          ujianWeight: weights.ujianWeight,
          isConfigured: weights.isConfigured,
        },
        subjects,
        selectedSubjectRecords,
        importHistory: (importHistory as any[]).map((b) => ({
          _id: String(b._id),
          subjectName: b.subjectId?.name || "Mata Pelajaran",
          teacherName: b.teacherId?.name || "Guru",
          importedByName: b.importedBy?.name || session.name,
          fileName: b.fileName,
          status: b.status,
          acceptedCount: b.acceptedCount,
          rejectedCount: b.rejectedCount,
          totalStudents: b.totalStudents,
          weightsSnapshot: b.weightsSnapshot,
          importedAt: b.importedAt,
        })),
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat data Rapor rombel";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
