import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  AcademicYear,
  ClassModel,
  HomeroomAssignment,
  User,
} from "@/models";
import { formatAcademicYearLabel } from "@/lib/academic-year-pure";

export async function POST(req: NextRequest) {
  const { session, error } = await requireRole("admin");
  if (error || !session) return error;

  try {
    await connectDB();
    const body = await req.json();
    const { academicYearId, assignments } = body as {
      academicYearId?: string;
      assignments?: Array<{ classId: string; teacherId: string | null }>;
    };

    if (!academicYearId || !Array.isArray(assignments)) {
      return NextResponse.json(
        {
          success: false,
          message: "Tahun ajaran dan daftar penugasan Wali Kelas wajib diisi.",
        },
        { status: 400 }
      );
    }

    const ay = await AcademicYear.findById(academicYearId).lean<{
      _id: mongoose.Types.ObjectId;
      name: string;
      semester: "Ganjil" | "Genap";
      isActive: boolean;
    } | null>();

    if (!ay) {
      return NextResponse.json(
        { success: false, message: "Tahun ajaran tidak ditemukan." },
        { status: 404 }
      );
    }

    const ayLabel = formatAcademicYearLabel(ay);

    // Check for duplicate teacherId in the submitted batch (1 guru = max 1 rombel per year)
    const seenTeachers = new Map<string, string>();
    const teacherIdsToVerify = new Set<string>();
    const classIdsToVerify = new Set<string>();

    for (const item of assignments) {
      if (!item.classId) continue;
      classIdsToVerify.add(String(item.classId));
      const tId = item.teacherId ? String(item.teacherId).trim() : "";
      if (tId) {
        if (seenTeachers.has(tId)) {
          return NextResponse.json(
            {
              success: false,
              message:
                "Satu guru hanya dapat ditugaskan sebagai Wali Kelas untuk satu rombel dalam tahun ajaran yang sama.",
            },
            { status: 409 }
          );
        }
        seenTeachers.set(tId, String(item.classId));
        teacherIdsToVerify.add(tId);
      }
    }

    // Verify all teachers are active Guru accounts
    if (teacherIdsToVerify.size > 0) {
      const validTeachers = await User.find({
        _id: { $in: Array.from(teacherIdsToVerify) },
        role: "guru",
        isActive: { $ne: false },
      })
        .select("_id")
        .lean();

      if (validTeachers.length !== teacherIdsToVerify.size) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Terdapat akun guru yang tidak valid atau berstatus nonaktif.",
          },
          { status: 400 }
        );
      }
    }

    // Check against existing HomeroomAssignment in the SAME academicYearId for classes not in this payload
    if (teacherIdsToVerify.size > 0) {
      const conflicts = await HomeroomAssignment.find({
        academicYearId: ay._id,
        teacherId: { $in: Array.from(teacherIdsToVerify) },
        classId: { $nin: Array.from(classIdsToVerify) },
      })
        .populate("teacherId", "name")
        .populate("classId", "name")
        .lean<Array<{ teacherId?: { name?: string }; classId?: { name?: string } }>>();

      if (conflicts.length > 0) {
        const c = conflicts[0];
        return NextResponse.json(
          {
            success: false,
            message: `Guru ${c.teacherId?.name || ""} sudah menjadi Wali Kelas di rombel ${c.classId?.name || "lain"} pada tahun ajaran ini.`,
          },
          { status: 409 }
        );
      }
    }

    // Upsert HomeroomAssignment for each row (clearing teacherId first on conflicts if swapping within batch)
    for (const item of assignments) {
      const tId = item.teacherId ? String(item.teacherId).trim() : null;
      await HomeroomAssignment.findOneAndUpdate(
        {
          academicYearId: ay._id,
          classId: item.classId,
        },
        {
          $set: {
            academicYear: ayLabel,
            teacherId: null,
          },
        },
        { upsert: true }
      );
      if (tId) {
        await HomeroomAssignment.findOneAndUpdate(
          {
            academicYearId: ay._id,
            classId: item.classId,
          },
          {
            $set: {
              academicYear: ayLabel,
              teacherId: new mongoose.Types.ObjectId(tId),
              assignedBy: new mongoose.Types.ObjectId(session.id),
            },
          },
          { upsert: true }
        );
      }
    }

    // ONLY sync ClassModel.homeroomTeacherId & User.isHomeroomTeacher if this academicYear is currently active!
    if (ay.isActive) {
      const activeClassIds = Array.from(classIdsToVerify);
      // Clear previous homeroom tags for teachers of these classes
      const prevClasses = await ClassModel.find({
        _id: { $in: activeClassIds },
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

      // Reset homeroomTeacherId on these classes first so swaps don't collide with unique_active_homeroom_teacher
      await ClassModel.updateMany(
        { _id: { $in: activeClassIds } },
        { $unset: { homeroomTeacherId: 1 } }
      );

      for (const item of assignments) {
        const tId = item.teacherId ? String(item.teacherId).trim() : null;
        if (tId) {
          await ClassModel.findByIdAndUpdate(item.classId, {
            $set: { homeroomTeacherId: new mongoose.Types.ObjectId(tId) },
          });
          await User.findByIdAndUpdate(tId, {
            $set: {
              isHomeroomTeacher: true,
              homeroomClassId: new mongoose.Types.ObjectId(item.classId),
            },
          });
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: `Penugasan Wali Kelas untuk ${ayLabel} berhasil disimpan.`,
    });
  } catch (err: unknown) {
    const mongoErr = err as { code?: number };
    if (mongoErr?.code === 11000) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Guru ini sudah ditugaskan sebagai Wali Kelas pada rombel lain di Tahun Ajaran ini.",
        },
        { status: 409 }
      );
    }
    const message =
      err instanceof Error
        ? err.message
        : "Gagal menyimpan penugasan Wali Kelas";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
