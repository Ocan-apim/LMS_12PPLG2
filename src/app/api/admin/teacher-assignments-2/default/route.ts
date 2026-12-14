import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  isSubjectApplicableTo,
  type ApplicableGrade,
} from "@/lib/subject-classification";
import { validateTeacherAssignmentForSubjectV2 } from "@/lib/penugasan-mapel-2";
import {
  AcademicYear,
  Department,
  Subject,
  SubjectGroupAssignment,
  SubjectRombelOverride,
} from "@/models";

export async function PUT(req: Request) {
  const { error, session } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const body = await req.json();
    const { academicYearId, departmentId, grade, subjectId, teacherId } = body;

    const numericGrade = Number(grade) as ApplicableGrade;
    if (numericGrade !== 10 && numericGrade !== 11 && numericGrade !== 12) {
      return NextResponse.json(
        { success: false, message: "Tingkat kelas harus 10, 11, atau 12." },
        { status: 400 }
      );
    }

    if (
      !mongoose.Types.ObjectId.isValid(String(academicYearId || "")) ||
      !mongoose.Types.ObjectId.isValid(String(departmentId || "")) ||
      !mongoose.Types.ObjectId.isValid(String(subjectId || "")) ||
      !mongoose.Types.ObjectId.isValid(String(teacherId || ""))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Parameter tahun ajaran, jurusan, mapel, atau guru tidak valid.",
        },
        { status: 400 }
      );
    }

    const [academicYear, department, subject] = await Promise.all([
      AcademicYear.findById(academicYearId).select("_id name semester").lean(),
      Department.findOne({ _id: departmentId, isActive: true })
        .select("_id code name")
        .lean(),
      Subject.findOne({ _id: subjectId, isActive: true })
        .select("_id name code category departmentId applicableGrades grade isActive")
        .lean() as unknown as Promise<{
        _id: mongoose.Types.ObjectId;
        name: string;
        code: string;
        category: string;
        departmentId?: mongoose.Types.ObjectId;
        applicableGrades?: number[];
        grade?: string;
        isActive?: boolean;
      } | null>,
    ]);

    if (!academicYear) {
      return NextResponse.json(
        { success: false, message: "Tahun ajaran tidak ditemukan." },
        { status: 404 }
      );
    }
    if (!department) {
      return NextResponse.json(
        { success: false, message: "Jurusan tidak ditemukan atau tidak aktif." },
        { status: 404 }
      );
    }
    if (!subject) {
      return NextResponse.json(
        { success: false, message: "Mata pelajaran tidak ditemukan." },
        { status: 404 }
      );
    }

    if (
      !isSubjectApplicableTo(subject, {
        departmentId: String(departmentId),
        grade: numericGrade,
      })
    ) {
      return NextResponse.json(
        {
          success: false,
          message: `Mata pelajaran ${subject.name} (${subject.code}) tidak berlaku untuk jurusan dan tingkat yang dipilih.`,
        },
        { status: 400 }
      );
    }

    const teacherCheck = await validateTeacherAssignmentForSubjectV2({
      teacherId: String(teacherId),
      subjectId: String(subjectId),
      academicYearId: String(academicYearId),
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

    const updated = await SubjectGroupAssignment.findOneAndUpdate(
      {
        academicYearId: new mongoose.Types.ObjectId(String(academicYearId)),
        departmentId: new mongoose.Types.ObjectId(String(departmentId)),
        grade: numericGrade,
        subjectId: new mongoose.Types.ObjectId(String(subjectId)),
      },
      {
        $set: {
          defaultTeacherId: new mongoose.Types.ObjectId(String(teacherId)),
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
      message: `Guru default untuk ${subject.name} berhasil disimpan.`,
      data: updated,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan guru default";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const body = await req.json().catch(() => ({}));
    const { groupAssignmentId, academicYearId, departmentId, grade, subjectId } =
      body as {
        groupAssignmentId?: string;
        academicYearId?: string;
        departmentId?: string;
        grade?: number;
        subjectId?: string;
      };

    let targetGroupId: mongoose.Types.ObjectId | null = null;

    if (
      groupAssignmentId &&
      mongoose.Types.ObjectId.isValid(groupAssignmentId)
    ) {
      targetGroupId = new mongoose.Types.ObjectId(groupAssignmentId);
    } else if (
      academicYearId &&
      departmentId &&
      subjectId &&
      mongoose.Types.ObjectId.isValid(academicYearId) &&
      mongoose.Types.ObjectId.isValid(departmentId) &&
      mongoose.Types.ObjectId.isValid(subjectId)
    ) {
      const found = (await SubjectGroupAssignment.findOne({
        academicYearId,
        departmentId,
        grade: Number(grade),
        subjectId,
      })
        .select("_id")
        .lean()) as { _id: mongoose.Types.ObjectId } | null;
      if (found) {
        targetGroupId = found._id;
      }
    }

    if (!targetGroupId) {
      return NextResponse.json(
        { success: false, message: "Penugasan kelompok tidak ditemukan." },
        { status: 404 }
      );
    }

    // Remove overrides for this group assignment and the group assignment itself
    // without touching subjects, teachers, rombels, CourseClass, or historical data.
    await Promise.all([
      SubjectRombelOverride.deleteMany({ groupAssignmentId: targetGroupId }),
      SubjectGroupAssignment.findByIdAndDelete(targetGroupId),
    ]);

    return NextResponse.json({
      success: true,
      message:
        "Penugasan default kelompok dan override terkait berhasil dihapus.",
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus penugasan kelompok";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
