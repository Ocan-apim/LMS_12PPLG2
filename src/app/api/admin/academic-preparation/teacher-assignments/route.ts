/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  AcademicAssignment,
  AcademicYear,
  ClassModel,
  Subject,
  User,
} from "@/models";
import { formatAcademicYearLabel } from "@/lib/academic-year-pure";
import {
  MAX_SUBJECTS_PER_TEACHER,
  syncTeacherSubjectRombelAssignments,
} from "@/lib/teacher-subject-assignments";

export async function POST(req: NextRequest) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const body = await req.json();
    const {
      action,
      sourceYearId,
      targetYearId,
      subjectId,
      classId,
      teacherId,
      subjects,
      subjectAssignments,
    } = body as {
      action?: "copy_from_source" | "sync_teacher" | "upsert" | "remove";
      sourceYearId?: string;
      targetYearId?: string;
      subjectId?: string;
      classId?: string;
      teacherId?: string;
      subjects?: string[];
      subjectAssignments?: Array<{
        subjectId: string;
        rombelIds?: string[];
        classIds?: string[];
      }>;
    };

    if (!targetYearId) {
      return NextResponse.json(
        { success: false, message: "Tahun ajaran tujuan wajib dipilih." },
        { status: 400 }
      );
    }

    const targetYear = await AcademicYear.findById(targetYearId).lean<any>();
    if (!targetYear) {
      return NextResponse.json(
        { success: false, message: "Tahun ajaran tujuan tidak ditemukan." },
        { status: 404 }
      );
    }
    const targetLabel = formatAcademicYearLabel(targetYear);

    if (action === "sync_teacher") {
      if (!teacherId || !mongoose.Types.ObjectId.isValid(teacherId)) {
        return NextResponse.json(
          { success: false, message: "Format ID guru tidak valid." },
          { status: 400 }
        );
      }

      const teacher = await User.findOne({
        _id: teacherId,
        role: "guru",
        isActive: true,
      })
        .select("_id name")
        .lean<{ _id: mongoose.Types.ObjectId; name: string } | null>();

      if (!teacher) {
        return NextResponse.json(
          { success: false, message: "Guru tidak ditemukan atau tidak aktif." },
          { status: 404 }
        );
      }

      const syncRes = await syncTeacherSubjectRombelAssignments({
        teacherId,
        subjectIds: Array.isArray(subjects) ? subjects : undefined,
        subjectAssignments: Array.isArray(subjectAssignments)
          ? subjectAssignments
          : undefined,
        academicYear: targetLabel,
      });

      if (!syncRes.valid) {
        return NextResponse.json(
          {
            success: false,
            message: syncRes.message || "Gagal memperbarui penugasan guru",
          },
          { status: syncRes.status || 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Penugasan mata pelajaran & rombel untuk ${teacher.name} pada ${targetLabel} berhasil diperbarui.`,
      });
    }

    if (action === "copy_from_source") {
      if (!sourceYearId) {
        return NextResponse.json(
          { success: false, message: "Tahun ajaran asal wajib dipilih." },
          { status: 400 }
        );
      }
      const sourceYear = await AcademicYear.findById(sourceYearId).lean<any>();
      if (!sourceYear) {
        return NextResponse.json(
          { success: false, message: "Tahun ajaran asal tidak ditemukan." },
          { status: 404 }
        );
      }
      const sourceLabel = formatAcademicYearLabel(sourceYear);

      const [sourceAssignments, existingTarget] = await Promise.all([
        AcademicAssignment.find({
          academicYear: sourceLabel,
          isActive: true,
        }).lean<any[]>(),
        AcademicAssignment.find({
          academicYear: targetLabel,
          isActive: true,
        }).lean<any[]>(),
      ]);

      const existingPairSet = new Set<string>(
        existingTarget.map((a) => `${a.subjectId}__${a.classId}`)
      );

      let copiedCount = 0;
      for (const sa of sourceAssignments) {
        const pairKey = `${sa.subjectId}__${sa.classId}`;
        if (existingPairSet.has(pairKey)) continue;

        await AcademicAssignment.findOneAndUpdate(
          {
            teacherId: sa.teacherId,
            subjectId: sa.subjectId,
            classId: sa.classId,
            academicYear: targetLabel,
          },
          { $set: { isActive: true } },
          { upsert: true }
        );
        copiedCount++;
      }

      return NextResponse.json({
        success: true,
        message: `Berhasil menyalin ${copiedCount} penugasan guru mapel dari ${sourceLabel} ke ${targetLabel}.`,
        data: { copiedCount },
      });
    }

    if (!subjectId || !classId) {
      return NextResponse.json(
        {
          success: false,
          message: "Mata pelajaran dan rombel wajib dipilih.",
        },
        { status: 400 }
      );
    }

    if (action === "remove") {
      await AcademicAssignment.updateMany(
        {
          subjectId,
          classId,
          academicYear: targetLabel,
        },
        { $set: { isActive: false } }
      );
      return NextResponse.json({
        success: true,
        message: "Penugasan guru mapel pada tahun ajaran tujuan berhasil dihapus.",
      });
    }

    if (action === "upsert") {
      if (!teacherId) {
        return NextResponse.json(
          { success: false, message: "Guru pengampu wajib dipilih." },
          { status: 400 }
        );
      }

      const [teacherDoc, subjectDoc, rombelDoc] = await Promise.all([
        User.findOne({ _id: teacherId, role: "guru", isActive: { $ne: false } }).lean(),
        Subject.findOne({ _id: subjectId, isActive: { $ne: false } }).lean(),
        ClassModel.findOne({ _id: classId, isActive: true }).lean(),
      ]);

      if (!teacherDoc || !subjectDoc || !rombelDoc) {
        return NextResponse.json(
          {
            success: false,
            message: "Guru, mata pelajaran, atau rombel tidak valid/aktif.",
          },
          { status: 400 }
        );
      }

      // Check max 2 subjects per teacher in targetLabel
      const teacherYearAssignments = await AcademicAssignment.find({
        teacherId,
        academicYear: targetLabel,
        isActive: true,
      })
        .select("subjectId")
        .lean<any[]>();
      const distinctSubjects = new Set(
        teacherYearAssignments.map((a) => String(a.subjectId))
      );
      if (
        !distinctSubjects.has(String(subjectId)) &&
        distinctSubjects.size >= MAX_SUBJECTS_PER_TEACHER
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `Guru sudah mengampu ${MAX_SUBJECTS_PER_TEACHER} mata pelajaran pada tahun ajaran ${targetLabel}.`,
          },
          { status: 409 }
        );
      }

      // Deactivate any previous teacher for this (subjectId, classId, targetLabel)
      await AcademicAssignment.updateMany(
        {
          subjectId,
          classId,
          academicYear: targetLabel,
          teacherId: { $ne: teacherId },
        },
        { $set: { isActive: false } }
      );

      await AcademicAssignment.findOneAndUpdate(
        {
          teacherId: new mongoose.Types.ObjectId(teacherId),
          subjectId: new mongoose.Types.ObjectId(subjectId),
          classId: new mongoose.Types.ObjectId(classId),
          academicYear: targetLabel,
        },
        { $set: { isActive: true } },
        { upsert: true, new: true }
      );

      // Ensure User.subjects & Subject.teacherIds link exists when targetYear is active
      if (targetYear.isActive) {
        await Promise.all([
          User.findByIdAndUpdate(teacherId, {
            $addToSet: { subjects: new mongoose.Types.ObjectId(subjectId) },
          }),
          Subject.findByIdAndUpdate(subjectId, {
            $addToSet: { teacherIds: new mongoose.Types.ObjectId(teacherId) },
          }),
        ]);
      }

      return NextResponse.json({
        success: true,
        message: "Penugasan guru mapel berhasil diperbarui.",
      });
    }

    return NextResponse.json(
      { success: false, message: "Aksi tidak dikenali." },
      { status: 400 }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal memperbarui penugasan guru mapel";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
