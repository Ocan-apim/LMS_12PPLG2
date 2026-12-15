/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  AcademicAssignment,
  AcademicYear,
  ClassModel,
  CourseClass,
  HomeroomAssignment,
  StudentEnrollment,
  Subject,
  User,
} from "@/models";
import {
  computeTeacherAssignmentContinuity,
  formatAcademicYearLabel,
  parseParallelNumber,
  proposeNextGrade,
  resolveAcademicYearStatus,
  resolveDestinationClassroom,
  type RombelLookupItem,
} from "@/lib/academic-year-pure";

export async function GET(req: NextRequest) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();

    const { searchParams } = new URL(req.url);
    const sourceYearIdParam = searchParams.get("sourceYearId") || "";
    const targetYearIdParam = searchParams.get("targetYearId") || "";

    const years: any[] = await AcademicYear.find()
      .sort({ name: -1, semester: -1 })
      .lean();

    const enrichedYears = years.map((y) => ({
      ...y,
      _id: String(y._id),
      label: formatAcademicYearLabel(y),
      status: resolveAcademicYearStatus(y),
    }));

    const activeYear =
      enrichedYears.find((y) => y.isActive) || enrichedYears[0] || null;
    const prepYear =
      enrichedYears.find((y) => y.status === "Persiapan") ||
      enrichedYears.find((y) => activeYear && y._id !== activeYear._id) ||
      activeYear;

    const sourceYear =
      enrichedYears.find((y) => y._id === sourceYearIdParam) || activeYear;
    const targetYear =
      enrichedYears.find((y) => y._id === targetYearIdParam) || prepYear;

    const [rombels, teachers, subjects] = await Promise.all([
      ClassModel.find({ isActive: true })
        .populate("departmentId", "name code")
        .populate("homeroomTeacherId", "name nip")
        .sort({ grade: 1, name: 1 })
        .lean<any[]>(),
      User.find({ role: "guru", isActive: { $ne: false } })
        .select("_id name nip degree kodeGuru email subjects")
        .sort({ name: 1 })
        .lean<any[]>(),
      Subject.find({ isActive: { $ne: false } })
        .populate("departmentId", "name code")
        .select("_id name code category departmentId")
        .sort({ category: 1, name: 1 })
        .lean<any[]>(),
    ]);

    if (!sourceYear || !targetYear) {
      return NextResponse.json({
        success: true,
        data: {
          academicYears: enrichedYears,
          sourceYear,
          targetYear,
          dashboardSummary: [],
          rombels: [],
          teachers: [],
          subjects: [],
          homeroomTable: [],
          teacherAssignmentContinuity: [],
          promotionCandidates: [],
          sourceCourseClassesCount: 0,
          targetCourseClassesCount: 0,
        },
      });
    }

    const [
      sourceHomerooms,
      targetHomerooms,
      sourceEnrollments,
      targetEnrollments,
      sourceAssignments,
      targetAssignments,
      sourceCourseClassesCount,
      targetCourseClassesCount,
    ] = await Promise.all([
      HomeroomAssignment.find({ academicYearId: sourceYear._id })
        .populate("teacherId", "name nip")
        .lean<any[]>(),
      HomeroomAssignment.find({ academicYearId: targetYear._id })
        .populate("teacherId", "name nip")
        .lean<any[]>(),
      StudentEnrollment.find({ academicYearId: sourceYear._id })
        .populate("studentId", "name nis nisn gender academicStatus isActive")
        .populate("classId", "name grade departmentId parallelNumber")
        .lean<any[]>(),
      StudentEnrollment.find({ academicYearId: targetYear._id })
        .populate("classId", "name grade")
        .lean<any[]>(),
      AcademicAssignment.find({
        academicYear: sourceYear.label,
        isActive: true,
      })
        .populate("teacherId", "name nip")
        .populate({
          path: "subjectId",
          select: "name code category departmentId isActive",
          populate: { path: "departmentId", select: "name code" },
        })
        .populate({
          path: "classId",
          select: "name grade departmentId isActive",
          populate: { path: "departmentId", select: "name code" },
        })
        .lean<any[]>(),
      AcademicAssignment.find({
        academicYear: targetYear.label,
        isActive: true,
      })
        .populate("teacherId", "name nip")
        .populate({
          path: "subjectId",
          select: "name code category departmentId isActive",
          populate: { path: "departmentId", select: "name code" },
        })
        .populate({
          path: "classId",
          select: "name grade departmentId isActive",
          populate: { path: "departmentId", select: "name code" },
        })
        .lean<any[]>(),
      CourseClass.countDocuments({
        academicYear: sourceYear.label,
        isActive: true,
        isArchived: { $ne: true },
      }),
      CourseClass.countDocuments({
        academicYear: targetYear.label,
        isActive: true,
        isArchived: { $ne: true },
      }),
    ]);

    // 1. Homeroom table
    const sourceHrByClass = new Map<string, any>(
      sourceHomerooms.map((h) => [String(h.classId), h])
    );
    const targetHrByClass = new Map<string, any>(
      targetHomerooms.map((h) => [String(h.classId), h])
    );

    let assignedHomeroomCount = 0;
    const homeroomTable = rombels.map((r) => {
      const rId = String(r._id);
      const srcHr = sourceHrByClass.get(rId);
      const tgtHr = targetHrByClass.get(rId);

      const previousTeacherName =
        srcHr?.teacherId?.name ||
        (sourceYear.isActive ? r.homeroomTeacherId?.name : null) ||
        null;

      const targetTeacherId = tgtHr?.teacherId?._id
        ? String(tgtHr.teacherId._id)
        : targetYear.isActive && r.homeroomTeacherId?._id
          ? String(r.homeroomTeacherId._id)
          : "";
      const targetTeacherName =
        tgtHr?.teacherId?.name ||
        (targetYear.isActive ? r.homeroomTeacherId?.name : null) ||
        null;

      if (targetTeacherId) assignedHomeroomCount++;

      return {
        classId: rId,
        className: r.name,
        grade: r.grade,
        departmentName: r.departmentId?.code || r.departmentId?.name || "-",
        previousTeacherName,
        targetTeacherId,
        targetTeacherName,
        status: targetTeacherId ? "Ditugaskan" : "Belum Ditugaskan",
      };
    });

    // 2. Teacher assignment continuity
    const continuityRows = computeTeacherAssignmentContinuity(
      sourceAssignments
        .filter((a) => a.teacherId && a.subjectId && a.classId)
        .map((a) => ({
          subjectId: String(a.subjectId._id),
          classId: String(a.classId._id),
          teacherId: String(a.teacherId._id),
          subjectName: a.subjectId.name,
          className: a.classId.name,
          teacherName: a.teacherId.name,
        })),
      targetAssignments
        .filter((a) => a.teacherId && a.subjectId && a.classId)
        .map((a) => ({
          subjectId: String(a.subjectId._id),
          classId: String(a.classId._id),
          teacherId: String(a.teacherId._id),
          subjectName: a.subjectId.name,
          className: a.classId.name,
          teacherName: a.teacherId.name,
        }))
    );

    // 3. Promotion candidates from sourceYear
    const rombelLookupList: RombelLookupItem[] = rombels.map((r) => ({
      _id: String(r._id),
      name: r.name,
      grade: r.grade,
      departmentId: r.departmentId?._id ? String(r.departmentId._id) : "",
      departmentCode: r.departmentId?.code || "",
      parallelNumber: parseParallelNumber(r.name, r.parallelNumber),
    }));

    const rombelById = new Map<string, RombelLookupItem>(
      rombelLookupList.map((r) => [r._id, r])
    );

    const targetEnrollByStudent = new Map<string, any>(
      targetEnrollments.map((e) => [String(e.studentId), e])
    );

    let promotionSources: Array<{
      studentId: string;
      name: string;
      nis: string;
      nisn: string;
      grade: "10" | "11" | "12";
      departmentId: string;
      classId: string;
      className: string;
      parallelNumber: number;
      enrollmentStatus: string;
      academicStatus: string;
    }> = [];

    if (sourceEnrollments.length > 0) {
      promotionSources = sourceEnrollments
        .filter((e) => e.studentId && e.classId)
        .map((e) => ({
          studentId: String(e.studentId._id),
          name: e.studentId.name,
          nis: e.studentId.nis || "-",
          nisn: e.studentId.nisn || "-",
          grade: e.grade,
          departmentId: e.departmentId ? String(e.departmentId) : "",
          classId: String(e.classId._id),
          className: e.classId.name,
          parallelNumber: e.classId.parallelNumber || 1,
          enrollmentStatus: e.status,
          academicStatus: e.studentId.academicStatus || "Aktif",
        }));
    } else if (sourceYear.isActive) {
      // Non-destructive read fallback for legacy students without StudentEnrollment rows
      const legacyStudents = await User.find({
        role: "siswa",
        isActive: true,
        academicStatus: { $ne: "Lulus" },
        classId: { $ne: null },
      })
        .populate("classId", "name grade departmentId parallelNumber")
        .select("_id name nis nisn grade departmentId classId academicStatus")
        .sort({ name: 1 })
        .lean<any[]>();

      promotionSources = legacyStudents
        .filter((s) => s.classId)
        .map((s) => ({
          studentId: String(s._id),
          name: s.name,
          nis: s.nis || "-",
          nisn: s.nisn || "-",
          grade: (s.grade || s.classId.grade || "10") as "10" | "11" | "12",
          departmentId: s.departmentId
            ? String(s.departmentId)
            : s.classId.departmentId
              ? String(s.classId.departmentId)
              : "",
          classId: String(s.classId._id),
          className: s.classId.name,
          parallelNumber: s.classId.parallelNumber || 1,
          enrollmentStatus: "Aktif",
          academicStatus: s.academicStatus || "Aktif",
        }));
    }

    const promotionCandidates = promotionSources.map((src) => {
      const proposal = proposeNextGrade(src.grade);
      const existingTarget = targetEnrollByStudent.get(src.studentId);
      const srcRombelInfo = rombelById.get(src.classId);
      const dest = resolveDestinationClassroom({
        sourceGrade: src.grade,
        sourceClassName: src.className,
        sourceDepartmentId: src.departmentId || srcRombelInfo?.departmentId || "",
        sourceDepartmentCode: srcRombelInfo?.departmentCode || "",
        sourceParallelNumber: src.parallelNumber || srcRombelInfo?.parallelNumber,
        rombels: rombelLookupList,
      });

      const proposedTargetClassId = existingTarget?.classId?._id
        ? String(existingTarget.classId._id)
        : dest.destinationRombel
          ? dest.destinationRombel._id
          : "";
      const proposedTargetClassName = existingTarget?.classId?.name
        ? existingTarget.classId.name
        : dest.destinationRombel
          ? dest.destinationRombel.name
          : null;

      return {
        ...src,
        proposedAction: proposal.isGraduatingCandidate ? "lulus" : "naik_kelas",
        proposedTargetClassId,
        proposedTargetClassName,
        expectedTargetClassName: dest.expectedClassName,
        missingDestinationClass:
          !proposal.isGraduatingCandidate && !dest.destinationRombel,
        alreadyProcessedInTarget:
          Boolean(existingTarget) ||
          src.academicStatus === "Lulus" ||
          src.academicStatus === "Pindah",
        targetClassName: existingTarget?.classId?.name || null,
      };
    });

    // 4. Teacher-first Guru Mapel assignments for targetYear (replicating Admin Penugasan Mapel)
    const targetAssignmentsByTeacher = new Map<string, any[]>();
    const targetRombelOwnership: Record<
      string,
      { teacherId: string; teacherName: string; assignmentId: string }
    > = {};

    for (const aa of targetAssignments) {
      if (!aa.teacherId || !aa.subjectId || !aa.classId) continue;
      if (aa.subjectId.isActive === false || aa.classId.isActive === false) {
        continue;
      }
      const tid = String(aa.teacherId._id);
      const sid = String(aa.subjectId._id);
      const cid = String(aa.classId._id);

      if (!targetAssignmentsByTeacher.has(tid)) {
        targetAssignmentsByTeacher.set(tid, []);
      }
      targetAssignmentsByTeacher.get(tid)!.push(aa);

      const ownerKey = `${sid}__${cid}`;
      if (!targetRombelOwnership[ownerKey]) {
        targetRombelOwnership[ownerKey] = {
          teacherId: tid,
          teacherName: aa.teacherId.name || "Guru",
          assignmentId: String(aa._id),
        };
      }
    }

    const sourceAssignmentsByTeacher = new Map<string, Set<string>>();
    for (const sa of sourceAssignments) {
      if (!sa.teacherId || !sa.subjectId || !sa.classId) continue;
      const tid = String(sa.teacherId._id);
      if (!sourceAssignmentsByTeacher.has(tid)) {
        sourceAssignmentsByTeacher.set(tid, new Set());
      }
      sourceAssignmentsByTeacher
        .get(tid)!
        .add(`${String(sa.subjectId._id)}__${String(sa.classId._id)}`);
    }

    const teacherFirstRows = teachers.map((t) => {
      const tid = String(t._id);
      const teacherAAs = targetAssignmentsByTeacher.get(tid) || [];
      const srcPairs = sourceAssignmentsByTeacher.get(tid) || new Set<string>();

      const subjectMap = new Map<
        string,
        {
          subjectId: string;
          subject: any;
          rombels: Array<{
            _id: string;
            name: string;
            grade: string;
            departmentId?: any;
            assignmentId: string;
            retainedFromSource: boolean;
          }>;
        }
      >();

      for (const aa of teacherAAs) {
        const sid = String(aa.subjectId._id);
        if (!subjectMap.has(sid)) {
          subjectMap.set(sid, {
            subjectId: sid,
            subject: {
              _id: sid,
              name: aa.subjectId.name,
              code: aa.subjectId.code,
              category: aa.subjectId.category || "Umum",
              departmentId: aa.subjectId.departmentId
                ? {
                    _id: String(
                      aa.subjectId.departmentId._id || aa.subjectId.departmentId
                    ),
                    name: aa.subjectId.departmentId.name || "",
                    code: aa.subjectId.departmentId.code || "",
                  }
                : null,
            },
            rombels: [],
          });
        }
        const entry = subjectMap.get(sid)!;
        const cid = String(aa.classId._id);
        if (!entry.rombels.some((r) => r._id === cid)) {
          entry.rombels.push({
            _id: cid,
            name: aa.classId.name,
            grade: aa.classId.grade,
            departmentId: aa.classId.departmentId || null,
            assignmentId: String(aa._id),
            retainedFromSource: srcPairs.has(`${sid}__${cid}`),
          });
        }
      }

      const subjectAssignments = Array.from(subjectMap.values()).sort((a, b) =>
        String(a.subject?.name || "").localeCompare(
          String(b.subject?.name || ""),
          "id"
        )
      );

      return {
        _id: tid,
        name: t.name,
        kodeGuru: t.kodeGuru || null,
        email: t.email || "",
        nip: t.nip || null,
        degree: t.degree || null,
        isActive: true,
        subjectAssignments,
        sourceAssignmentCount: srcPairs.size,
      };
    });

    const processedCount = promotionCandidates.filter(
      (p) => p.alreadyProcessedInTarget
    ).length;

    const dashboardSummary = [
      {
        key: "tahun_ajaran",
        label: "Tahun Ajaran Tujuan",
        status: targetYear ? "Selesai" : "Belum dimulai",
        detail: targetYear.label,
      },
      {
        key: "rombel",
        label: "Struktur Rombel",
        status: rombels.length > 0 ? "Selesai" : "Belum dimulai",
        detail: `${rombels.length} rombel aktif`,
      },
      {
        key: "kenaikan_kelas",
        label: "Kenaikan Kelas & Kelulusan",
        status:
          promotionCandidates.length === 0
            ? "Belum dimulai"
            : processedCount === promotionCandidates.length
              ? "Selesai"
              : processedCount > 0
                ? "Sebagian"
                : "Belum dimulai",
        detail: `${processedCount} / ${promotionCandidates.length} siswa diproses`,
      },
      {
        key: "wali_kelas",
        label: "Penugasan Wali Kelas",
        status:
          rombels.length === 0
            ? "Belum dimulai"
            : assignedHomeroomCount === rombels.length
              ? "Selesai"
              : assignedHomeroomCount > 0
                ? "Sebagian"
                : "Belum dimulai",
        detail: `${assignedHomeroomCount} / ${rombels.length} rombel ditugaskan`,
      },
      {
        key: "guru_mapel",
        label: "Penugasan Guru Mapel",
        status:
          targetAssignments.length === 0
            ? "Belum dimulai"
            : targetAssignments.length >= sourceAssignments.length &&
                sourceAssignments.length > 0
              ? "Selesai"
              : "Sebagian",
        detail: `${targetAssignments.length} penugasan aktif pada tahun tujuan`,
      },
      {
        key: "kelas_mapel",
        label: "Kelas Mapel Tahun Baru",
        status: targetCourseClassesCount > 0 ? "Aktif" : "Belum dimulai",
        detail: `${targetCourseClassesCount} Kelas Mapel dibuat`,
      },
    ];

    return NextResponse.json({
      success: true,
      data: {
        academicYears: enrichedYears,
        sourceYear,
        targetYear,
        dashboardSummary,
        rombels: rombels.map((r) => ({
          _id: String(r._id),
          name: r.name,
          grade: r.grade,
          departmentId: r.departmentId
            ? {
                _id: String(r.departmentId._id || r.departmentId),
                name: r.departmentId.name || "",
                code: r.departmentId.code || "",
              }
            : null,
          departmentName: r.departmentId?.code || r.departmentId?.name || "-",
          parallelNumber: parseParallelNumber(r.name, r.parallelNumber),
        })),
        teachers: teachers.map((t) => ({
          _id: String(t._id),
          name: t.name,
          nip: t.nip || "-",
          degree: t.degree || null,
          kodeGuru: t.kodeGuru || null,
        })),
        subjects: subjects.map((s) => ({
          _id: String(s._id),
          name: s.name,
          code: s.code,
          category: s.category,
          departmentId: s.departmentId
            ? {
                _id: String(s.departmentId._id || s.departmentId),
                name: s.departmentId.name || "",
                code: s.departmentId.code || "",
              }
            : null,
        })),
        homeroomTable,
        teacherAssignmentContinuity: continuityRows,
        teacherFirstRows,
        targetRombelOwnership,
        promotionCandidates,
        sourceCourseClassesCount,
        targetCourseClassesCount,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal memuat data persiapan tahun ajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
