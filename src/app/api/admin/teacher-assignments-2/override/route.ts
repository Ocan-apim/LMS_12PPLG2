import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { validateTeacherAssignmentForSubjectV2 } from "@/lib/penugasan-mapel-2";
import {
  ClassModel,
  SubjectGroupAssignment,
  SubjectRombelOverride,
} from "@/models";

export async function PUT(req: Request) {
  const { error, session } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const body = await req.json();
    const { groupAssignmentId, classId, teacherId } = body;

    if (
      !mongoose.Types.ObjectId.isValid(String(groupAssignmentId || "")) ||
      !mongoose.Types.ObjectId.isValid(String(classId || "")) ||
      !mongoose.Types.ObjectId.isValid(String(teacherId || ""))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Parameter groupAssignmentId, classId, atau teacherId tidak valid.",
        },
        { status: 400 }
      );
    }

    const [groupAssignment, rombel] = await Promise.all([
      SubjectGroupAssignment.findById(groupAssignmentId).lean() as unknown as Promise<{
        _id: mongoose.Types.ObjectId;
        academicYearId: mongoose.Types.ObjectId;
        departmentId: mongoose.Types.ObjectId;
        grade: number;
        subjectId: mongoose.Types.ObjectId;
      } | null>,
      ClassModel.findOne({ _id: classId, isActive: true })
        .select("_id name departmentId grade")
        .lean() as unknown as Promise<{
        _id: mongoose.Types.ObjectId;
        name: string;
        departmentId?: mongoose.Types.ObjectId;
        grade: string;
      } | null>,
    ]);

    if (!groupAssignment) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Penugasan default kelompok belum ditetapkan. Tetapkan guru default terlebih dahulu.",
        },
        { status: 404 }
      );
    }

    if (!rombel) {
      return NextResponse.json(
        { success: false, message: "Rombel tidak ditemukan atau tidak aktif." },
        { status: 404 }
      );
    }

    // Verify rombel belongs to the same Jurusan and Tingkat as the group assignment
    if (
      String(rombel.departmentId || "") !== String(groupAssignment.departmentId) ||
      String(rombel.grade) !== String(groupAssignment.grade)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: `Rombel ${rombel.name} tidak termasuk dalam jurusan dan tingkat kelompok penugasan ini.`,
        },
        { status: 400 }
      );
    }

    const teacherCheck = await validateTeacherAssignmentForSubjectV2({
      teacherId: String(teacherId),
      subjectId: String(groupAssignment.subjectId),
      academicYearId: String(groupAssignment.academicYearId),
    });

    if (!teacherCheck.valid) {
      return NextResponse.json(
        { success: false, message: teacherCheck.message },
        { status: teacherCheck.status || 400 }
      );
    }

    const actorId =
      session?.id && mongoose.Types.ObjectId.isValid(session.id)
        ? new mongoose.Types.ObjectId(session.id)
        : undefined;

    const updated = await SubjectRombelOverride.findOneAndUpdate(
      {
        groupAssignmentId: groupAssignment._id,
        classId: rombel._id,
      },
      {
        $set: {
          academicYearId: groupAssignment.academicYearId,
          subjectId: groupAssignment.subjectId,
          teacherId: new mongoose.Types.ObjectId(String(teacherId)),
          ...(actorId ? { updatedBy: actorId } : {}),
        },
        $setOnInsert: {
          ...(actorId ? { createdBy: actorId } : {}),
        },
      },
      { upsert: true, new: true }
    );

    return NextResponse.json({
      success: true,
      message: `Override guru untuk rombel ${rombel.name} berhasil disimpan.`,
      data: updated,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan override rombel";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const body = await req.json().catch(() => ({}));
    const { groupAssignmentId, classId } = body as {
      groupAssignmentId?: string;
      classId?: string;
    };

    if (
      !mongoose.Types.ObjectId.isValid(String(groupAssignmentId || "")) ||
      !mongoose.Types.ObjectId.isValid(String(classId || ""))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Parameter groupAssignmentId atau classId tidak valid.",
        },
        { status: 400 }
      );
    }

    const deleted = await SubjectRombelOverride.findOneAndDelete({
      groupAssignmentId: new mongoose.Types.ObjectId(String(groupAssignmentId)),
      classId: new mongoose.Types.ObjectId(String(classId)),
    });

    if (!deleted) {
      return NextResponse.json(
        { success: false, message: "Override rombel tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message:
        "Override rombel dihapus. Rombel kini mengikuti guru default kelompok.",
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus override rombel";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
