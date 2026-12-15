import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  AcademicYear,
  ClassModel,
  HomeroomAssignment,
  SchoolSetting,
  StudentEnrollment,
  User,
} from "@/models";
import { formatAcademicYearLabel } from "@/lib/academic-year-pure";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(_req: Request, context: RouteContext) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const targetYear = await AcademicYear.findById(id);
    if (!targetYear) {
      return NextResponse.json(
        { success: false, message: "Tahun ajaran tidak ditemukan" },
        { status: 404 }
      );
    }

    const now = new Date();
    const currentRealYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    const currentRealAcademicStartYear =
      currentMonth >= 7 ? currentRealYear : currentRealYear - 1;
    const minAllowableStartYear = Math.min(currentRealAcademicStartYear, 2025);

    const targetStart = parseInt(
      targetYear.name.match(/\d{4}/)?.[0] || "0",
      10
    );
    const isPast = targetStart > 0 && targetStart < minAllowableStartYear;

    if (isPast) {
      return NextResponse.json(
        {
          success: false,
          message: `Tahun ajaran periode lampau (${targetYear.name}) tidak dapat diaktifkan kembali`,
        },
        { status: 400 }
      );
    }

    // Archive previously active academic year(s) without modifying student/class/teacher records
    await AcademicYear.updateMany(
      { isActive: true, _id: { $ne: targetYear._id } },
      { $set: { isActive: false, status: "Arsip", archivedAt: new Date() } }
    );
    await AcademicYear.updateMany(
      { _id: { $ne: targetYear._id } },
      { $set: { isActive: false } }
    );
    targetYear.isActive = true;
    targetYear.status = "Aktif";
    targetYear.archivedAt = null;
    await targetYear.save();

    const activeLabel = formatAcademicYearLabel({
      name: targetYear.name,
      semester: targetYear.semester,
    });

    await SchoolSetting.findOneAndUpdate(
      {},
      { currentAcademicYear: activeLabel },
      { upsert: true }
    );

    // Sync prepared StudentEnrollments for this year into User & ClassModel if any exist
    const targetEnrollments = await StudentEnrollment.find({
      academicYearId: targetYear._id,
      status: "Aktif",
    })
      .select("studentId classId grade departmentId")
      .lean<
        Array<{
          studentId: unknown;
          classId: unknown;
          grade: string;
          departmentId?: unknown;
        }>
      >();

    if (targetEnrollments.length > 0) {
      const classStudentMap = new Map<string, unknown[]>();
      for (const enr of targetEnrollments) {
        const cid = String(enr.classId);
        if (!classStudentMap.has(cid)) classStudentMap.set(cid, []);
        classStudentMap.get(cid)!.push(enr.studentId);

        await User.findByIdAndUpdate(enr.studentId, {
          $set: {
            classId: enr.classId,
            grade: enr.grade,
            ...(enr.departmentId ? { departmentId: enr.departmentId } : {}),
            academicYear: activeLabel,
            academicStatus: "Aktif",
          },
        });
      }

      const enrolledStudentIds = targetEnrollments.map((e) => e.studentId);
      await ClassModel.updateMany(
        { isActive: true },
        { $pull: { studentIds: { $in: enrolledStudentIds } } }
      );
      for (const [cid, sIds] of classStudentMap.entries()) {
        await ClassModel.findByIdAndUpdate(cid, {
          $addToSet: { studentIds: { $each: sIds } },
        });
      }
    }

    // Sync prepared HomeroomAssignments for this year into ClassModel & User if any exist
    const targetHomerooms = await HomeroomAssignment.find({
      academicYearId: targetYear._id,
    })
      .select("classId teacherId")
      .lean<Array<{ classId: unknown; teacherId?: unknown }>>();

    if (targetHomerooms.length > 0) {
      const targetClassIds = targetHomerooms.map((h) => h.classId);
      const prevClasses = await ClassModel.find({
        _id: { $in: targetClassIds },
        homeroomTeacherId: { $ne: null },
      })
        .select("homeroomTeacherId")
        .lean<Array<{ homeroomTeacherId?: unknown }>>();
      const prevTeacherIds = prevClasses
        .map((c) => c.homeroomTeacherId)
        .filter(Boolean);
      if (prevTeacherIds.length > 0) {
        await User.updateMany(
          { _id: { $in: prevTeacherIds } },
          { $set: { isHomeroomTeacher: false }, $unset: { homeroomClassId: 1 } }
        );
      }
      await ClassModel.updateMany(
        { _id: { $in: targetClassIds } },
        { $unset: { homeroomTeacherId: 1 } }
      );
      for (const hr of targetHomerooms) {
        if (hr.teacherId) {
          await ClassModel.findByIdAndUpdate(hr.classId, {
            $set: { homeroomTeacherId: hr.teacherId },
          });
          await User.findByIdAndUpdate(hr.teacherId, {
            $set: { isHomeroomTeacher: true, homeroomClassId: hr.classId },
          });
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: `Tahun ajaran ${targetYear.name} (${targetYear.semester}) berhasil diaktifkan`,
      data: targetYear,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal mengaktifkan tahun ajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
