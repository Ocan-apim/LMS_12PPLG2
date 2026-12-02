/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { AcademicAssignment, User, Subject, ClassModel } from "@/models";
import {
  MAX_SUBJECTS_PER_TEACHER,
  checkSubjectRombelMajorCompatibility,
  cleanupUnusedTeacherSubjectLink,
  findConflictingSubjectRombelTeacher,
  getActiveAcademicYearString,
  getTeacherActiveDistinctSubjectIds,
} from "@/lib/teacher-subject-assignments";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PUT(req: Request, context: RouteContext) {
  const { error } = await requireRole("kurikulum");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Format ID penugasan tidak valid" },
        { status: 400 }
      );
    }

    const currentAssignment: any = await AcademicAssignment.findById(id).lean();
    if (!currentAssignment) {
      return NextResponse.json(
        { success: false, message: "Penugasan tidak ditemukan" },
        { status: 404 }
      );
    }

    const body = await req.json();
    const { teacherId, subjectId, classId, academicYear } = body;

    if (!teacherId || !subjectId || !classId) {
      return NextResponse.json(
        {
          success: false,
          message: "Guru, mata pelajaran, dan kelas rombel wajib dipilih",
        },
        { status: 400 }
      );
    }

    if (
      !mongoose.Types.ObjectId.isValid(String(teacherId)) ||
      !mongoose.Types.ObjectId.isValid(String(subjectId)) ||
      !mongoose.Types.ObjectId.isValid(String(classId))
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Format ID guru, mata pelajaran, atau kelas rombel tidak valid",
        },
        { status: 400 }
      );
    }

    const [teacherDoc, subjectDoc, rombelDoc] = await Promise.all([
      User.findOne({ _id: teacherId, role: "guru", isActive: true }).lean(),
      Subject.findOne({ _id: subjectId, isActive: true })
        .populate("departmentId", "name code")
        .lean(),
      ClassModel.findOne({ _id: classId, isActive: true })
        .populate("departmentId", "name code")
        .lean(),
    ]);

    if (!teacherDoc) {
      return NextResponse.json(
        { success: false, message: "Guru tidak ditemukan atau tidak aktif" },
        { status: 404 }
      );
    }
    if (!subjectDoc) {
      return NextResponse.json(
        {
          success: false,
          message: "Mata pelajaran tidak ditemukan atau tidak aktif",
        },
        { status: 404 }
      );
    }
    if (!rombelDoc) {
      return NextResponse.json(
        { success: false, message: "Rombel tidak ditemukan atau tidak aktif" },
        { status: 404 }
      );
    }

    // Rule 1 & 2: Max 2 distinct subjects per teacher
    const existingDistinctSubjects = await getTeacherActiveDistinctSubjectIds(
      String(teacherId),
      { excludeAssignmentId: id }
    );
    const targetSubjectStr = String((subjectDoc as any)._id);
    if (
      !existingDistinctSubjects.includes(targetSubjectStr) &&
      existingDistinctSubjects.length >= MAX_SUBJECTS_PER_TEACHER
    ) {
      return NextResponse.json(
        {
          success: false,
          message: `Guru hanya dapat ditugaskan maksimal ${MAX_SUBJECTS_PER_TEACHER} mata pelajaran berbeda.`,
        },
        { status: 400 }
      );
    }

    const compat = checkSubjectRombelMajorCompatibility(subjectDoc, rombelDoc);
    if (!compat.eligible) {
      return NextResponse.json(
        { success: false, message: compat.message },
        { status: 400 }
      );
    }

    // Rule 3 & 4: A (subject, rombel) combination can only have one assigned teacher
    const conflictCheck = await findConflictingSubjectRombelTeacher({
      subjectId: (subjectDoc as any)._id,
      classId: (rombelDoc as any)._id,
      teacherId: (teacherDoc as any)._id,
      excludeAssignmentId: id,
    });
    if (conflictCheck.conflict) {
      return NextResponse.json(
        {
          success: false,
          message: `Mata pelajaran "${(subjectDoc as any).name}" pada Rombel "${(rombelDoc as any).name}" sudah ditugaskan kepada guru ${conflictCheck.assignedTeacherName}. Satu kombinasi mata pelajaran dan rombel hanya boleh memiliki 1 guru pengampu.`,
        },
        { status: 409 }
      );
    }

    const year = academicYear || (await getActiveAcademicYearString());
    const existing = await AcademicAssignment.findOne({
      _id: { $ne: id },
      teacherId,
      subjectId,
      classId,
      isActive: true,
    });

    if (existing) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Penugasan guru ini untuk kelas dan mata pelajaran tersebut sudah ada",
        },
        { status: 409 }
      );
    }

    const updated = await AcademicAssignment.findByIdAndUpdate(
      id,
      {
        teacherId,
        subjectId,
        classId,
        academicYear: year,
      },
      { new: true }
    )
      .populate("teacherId", "name nip email degree")
      .populate({
        path: "subjectId",
        select: "name code category departmentId",
        populate: { path: "departmentId", select: "name code" },
      })
      .populate({
        path: "classId",
        select: "name grade departmentId",
        populate: { path: "departmentId", select: "name code" },
      });

    if (!updated) {
      return NextResponse.json(
        { success: false, message: "Penugasan tidak ditemukan" },
        { status: 404 }
      );
    }

    await Promise.all([
      User.findByIdAndUpdate(teacherId, {
        $addToSet: { subjects: (subjectDoc as any)._id },
      }),
      Subject.findByIdAndUpdate((subjectDoc as any)._id, {
        $addToSet: { teacherIds: (teacherDoc as any)._id },
      }),
    ]);

    // If teacher or subject changed, clean up old unused subject link without touching CourseClass
    if (
      String(currentAssignment.teacherId) !== String(teacherId) ||
      String(currentAssignment.subjectId) !== String(subjectId)
    ) {
      await cleanupUnusedTeacherSubjectLink(
        currentAssignment.teacherId,
        currentAssignment.subjectId
      );
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui penugasan";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  return PUT(req, context);
}

export async function DELETE(_req: Request, context: RouteContext) {
  const { error } = await requireRole("kurikulum");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const deleted = await AcademicAssignment.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json(
        { success: false, message: "Penugasan tidak ditemukan" },
        { status: 404 }
      );
    }

    // Rule 5: Keep User.subjects / Subject.teacherIds clean without deleting any Mapel Class records
    await cleanupUnusedTeacherSubjectLink(deleted.teacherId, deleted.subjectId);

    return NextResponse.json({
      success: true,
      message: "Penugasan berhasil dihapus",
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus penugasan";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
