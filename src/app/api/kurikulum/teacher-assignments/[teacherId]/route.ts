import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { User } from "@/models";
import {
  getTeacherAssignedSubjectsAndRombels,
  syncTeacherSubjectRombelAssignments,
} from "@/lib/teacher-subject-assignments";

type RouteContext = {
  params: Promise<{ teacherId: string }>;
};

export async function GET(_req: Request, context: RouteContext) {
  const { error } = await requireRole("kurikulum");
  if (error) return error;

  try {
    const { teacherId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(teacherId)) {
      return NextResponse.json(
        { success: false, message: "Format ID guru tidak valid" },
        { status: 400 }
      );
    }

    await connectDB();
    const teacher = await User.findOne({ _id: teacherId, role: "guru" })
      .populate({
        path: "subjects",
        select: "name code category departmentId",
        populate: { path: "departmentId", select: "name code" },
      })
      .select("-password")
      .lean();

    if (!teacher) {
      return NextResponse.json(
        { success: false, message: "Guru tidak ditemukan" },
        { status: 404 }
      );
    }

    const subjectAssignments =
      await getTeacherAssignedSubjectsAndRombels(teacherId);

    return NextResponse.json({
      success: true,
      data: {
        ...teacher,
        subjectAssignments,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat penugasan guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PUT(req: Request, context: RouteContext) {
  const { error } = await requireRole("kurikulum");
  if (error) return error;

  try {
    const { teacherId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(teacherId)) {
      return NextResponse.json(
        { success: false, message: "Format ID guru tidak valid" },
        { status: 400 }
      );
    }

    await connectDB();

    const teacher = await User.findOne({
      _id: teacherId,
      role: "guru",
      isActive: true,
    })
      .select("_id name")
      .lean();

    if (!teacher) {
      return NextResponse.json(
        { success: false, message: "Guru tidak ditemukan atau tidak aktif" },
        { status: 404 }
      );
    }

    const body = await req.json();
    const { subjects, subjectAssignments, academicYear } = body;

    const syncRes = await syncTeacherSubjectRombelAssignments({
      teacherId,
      subjectIds: Array.isArray(subjects) ? subjects : undefined,
      subjectAssignments: Array.isArray(subjectAssignments)
        ? subjectAssignments
        : undefined,
      academicYear:
        typeof academicYear === "string" && academicYear.trim()
          ? academicYear.trim()
          : undefined,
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

    const [updatedTeacher, updatedSubjectAssignments] = await Promise.all([
      User.findById(teacherId)
        .populate({
          path: "subjects",
          select: "name code category departmentId",
          populate: { path: "departmentId", select: "name code" },
        })
        .select("-password")
        .lean(),
      getTeacherAssignedSubjectsAndRombels(teacherId),
    ]);

    return NextResponse.json({
      success: true,
      message: "Penugasan mata pelajaran dan rombel guru berhasil diperbarui",
      data: {
        ...updatedTeacher,
        subjectAssignments: updatedSubjectAssignments,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui penugasan guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  return PUT(req, context);
}
