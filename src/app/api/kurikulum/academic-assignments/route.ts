/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { AcademicAssignment, User, Subject, ClassModel } from "@/models";
import {
  MAX_SUBJECTS_PER_TEACHER,
  checkSubjectRombelMajorCompatibility,
  findConflictingSubjectRombelTeacher,
  getActiveAcademicYearString,
  getTeacherActiveDistinctSubjectIds,
} from "@/lib/teacher-subject-assignments";

export async function GET(req: Request) {
  const { error } = await requireRole("kurikulum");
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const classId = searchParams.get("classId");
    const teacherId = searchParams.get("teacherId");
    const subjectId = searchParams.get("subjectId");

    const query: Record<string, unknown> = { isActive: true };
    if (classId) query.classId = classId;
    if (teacherId) query.teacherId = teacherId;
    if (subjectId) query.subjectId = subjectId;

    const assignments = await AcademicAssignment.find(query)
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
      })
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({ success: true, data: assignments });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat penugasan akademik";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { error } = await requireRole("kurikulum");
  if (error) return error;

  try {
    await connectDB();
    const body = await req.json();

    const { teacherId, subjectId, classId, classIds, rombelIds, academicYear } =
      body;

    const rawClassList: string[] =
      Array.isArray(classIds) && classIds.length > 0
        ? classIds
        : Array.isArray(rombelIds) && rombelIds.length > 0
        ? rombelIds
        : classId
        ? [classId]
        : [];

    const targetClassIds = Array.from(
      new Set(rawClassList.map((id) => String(id || "").trim()).filter(Boolean))
    );

    if (!teacherId || !subjectId || targetClassIds.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Guru, mata pelajaran, dan minimal satu kelas rombel wajib dipilih",
        },
        { status: 400 }
      );
    }

    if (
      !mongoose.Types.ObjectId.isValid(String(teacherId)) ||
      !mongoose.Types.ObjectId.isValid(String(subjectId)) ||
      targetClassIds.some((cid) => !mongoose.Types.ObjectId.isValid(cid))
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

    const [teacherDoc, subjectDoc, rombelDocs] = await Promise.all([
      User.findOne({ _id: teacherId, role: "guru", isActive: true }).lean(),
      Subject.findOne({ _id: subjectId, isActive: true })
        .populate("departmentId", "name code")
        .lean(),
      ClassModel.find({
        _id: {
          $in: targetClassIds.map((cid) => new mongoose.Types.ObjectId(cid)),
        },
        isActive: true,
      })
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

    if (rombelDocs.length !== targetClassIds.length) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Salah satu Rombel yang dipilih tidak ditemukan atau tidak aktif",
        },
        { status: 404 }
      );
    }

    // Rule 1 & 2: Maximum 2 distinct assigned subjects per teacher
    const existingDistinctSubjects = await getTeacherActiveDistinctSubjectIds(
      String(teacherId)
    );
    const targetSubjectStr = String((subjectDoc as any)._id);
    if (
      !existingDistinctSubjects.includes(targetSubjectStr) &&
      existingDistinctSubjects.length >= MAX_SUBJECTS_PER_TEACHER
    ) {
      return NextResponse.json(
        {
          success: false,
          message: `Guru hanya dapat ditugaskan maksimal ${MAX_SUBJECTS_PER_TEACHER} mata pelajaran berbeda. Guru ini sudah memiliki ${existingDistinctSubjects.length} mata pelajaran aktif.`,
        },
        { status: 400 }
      );
    }

    // Validate major compatibility AND single-teacher-per-(subject, rombel) for every selected rombel
    for (const rDoc of rombelDocs as any[]) {
      const compat = checkSubjectRombelMajorCompatibility(subjectDoc, rDoc);
      if (!compat.eligible) {
        return NextResponse.json(
          {
            success: false,
            message: compat.message,
          },
          { status: 400 }
        );
      }

      // Rule 3 & 4: A (subject, rombel) combination can only have one assigned teacher
      const conflictCheck = await findConflictingSubjectRombelTeacher({
        subjectId: (subjectDoc as any)._id,
        classId: rDoc._id,
        teacherId: (teacherDoc as any)._id,
      });
      if (conflictCheck.conflict) {
        return NextResponse.json(
          {
            success: false,
            message: `Mata pelajaran "${(subjectDoc as any).name}" pada Rombel "${rDoc.name}" sudah ditugaskan kepada guru ${conflictCheck.assignedTeacherName}. Satu kombinasi mata pelajaran dan rombel hanya boleh memiliki 1 guru pengampu.`,
          },
          { status: 409 }
        );
      }
    }

    const year = academicYear || (await getActiveAcademicYearString());

    const createdAssignments = [];
    const skippedClasses = [];

    for (const cid of targetClassIds) {
      // Prevent duplicate (teacherId, subjectId, classId) assignments
      const existing = await AcademicAssignment.findOne({
        teacherId,
        subjectId,
        classId: cid,
        isActive: true,
      });

      if (existing) {
        skippedClasses.push(cid);
        continue;
      }

      // Check if an inactive assignment exists for the same key and reactivate, or create new
      const inactiveSameYear = await AcademicAssignment.findOne({
        teacherId,
        subjectId,
        classId: cid,
        academicYear: year,
      });

      if (inactiveSameYear) {
        inactiveSameYear.isActive = true;
        await inactiveSameYear.save();
        createdAssignments.push(inactiveSameYear);
      } else {
        const created = await AcademicAssignment.create({
          teacherId,
          subjectId,
          classId: cid,
          academicYear: year,
          isActive: true,
        });
        createdAssignments.push(created);
      }
    }

    if (createdAssignments.length === 0 && skippedClasses.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Penugasan guru dan mata pelajaran untuk rombel yang dipilih sudah terdaftar sebelumnya",
        },
        { status: 409 }
      );
    }

    // Ensure User.subjects and Subject.teacherIds stay synchronized (never auto-creates CourseClass)
    await Promise.all([
      User.findByIdAndUpdate(teacherId, {
        $addToSet: { subjects: (subjectDoc as any)._id },
      }),
      Subject.findByIdAndUpdate((subjectDoc as any)._id, {
        $addToSet: { teacherIds: (teacherDoc as any)._id },
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        message: `Berhasil menugaskan pengajar ke ${createdAssignments.length} kelas rombel`,
        data: createdAssignments,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menambahkan penugasan";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
