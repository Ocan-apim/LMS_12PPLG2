import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { Assignment, CourseClass, Submission } from "@/models";
import { isCourseClassArchived } from "@/lib/teacher-subject-assignments";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_req: Request, context: RouteContext) {
  const { session, error } = await requireRole(["siswa", "guru", "admin", "kurikulum", "kepsek"]);
  if (error || !session) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const isStudent = session.role === "siswa";
    const isStaff = ["guru", "admin", "kurikulum", "kepsek"].includes(session.role);

    // 1. Fetch assignment
    const assignment: any = await Assignment.findById(id)
      .populate("teacherId", "name email degree title")
      .populate("subjectId", "name code category")
      .populate({
        path: "courseClassId",
        select: "name code bannerColor studentIds subjectId isActive isArchived archivedAt",
        populate: { path: "subjectId", select: "name code category" },
      })
      .lean();

    const courseClass = assignment?.courseClassId as any;
    const isArchivedClass = isCourseClassArchived(courseClass);

    if (!assignment || (assignment.isArchived && !isArchivedClass)) {
      return NextResponse.json(
        { success: false, message: "Tugas tidak ditemukan atau telah diarsipkan" },
        { status: 404 }
      );
    }

    // 2. Security Check: Enforce class membership only for students
    if (isStudent) {
      if (
        !courseClass ||
        !Array.isArray(courseClass.studentIds) ||
        !courseClass.studentIds.map((sid: any) => sid.toString()).includes(session.id)
      ) {
        return NextResponse.json(
          { success: false, message: "Akses ditolak: Anda tidak terdaftar di kelas tugas ini" },
          { status: 403 }
        );
      }
    }

    // 3. Fetch student's own submission (strictly isolated by session.id)
    let studentSubmission: any = null;
    if (isStudent) {
      studentSubmission = await Submission.findOne({
        assignmentId: id,
        studentId: session.id,
      }).lean();
    }

    // 4. Calculate submission status
    const now = new Date();
    const dueDate = assignment.dueDate ? new Date(assignment.dueDate) : null;
    let submissionStatus: "assigned" | "turned_in" | "late" | "graded" = "assigned";

    if (studentSubmission) {
      submissionStatus = studentSubmission.status;
    } else if (dueDate && dueDate < now) {
      submissionStatus = "late"; // Overdue/missing
    }

    // 5. Clean comments (ensure every comment has a persistent _id in MongoDB, sorted by timestamp asc)
    let rawComments = Array.isArray(assignment.comments) ? assignment.comments : [];
    let needsIdFix = false;
    rawComments = rawComments.map((c: any) => {
      if (!c._id) {
        needsIdFix = true;
        return { ...c, _id: new mongoose.Types.ObjectId() };
      }
      return c;
    });
    if (needsIdFix && mongoose.Types.ObjectId.isValid(id)) {
      await Assignment.collection.updateOne(
        { _id: new mongoose.Types.ObjectId(id) },
        { $set: { comments: rawComments } }
      );
    }

    const comments = rawComments.sort(
      (a: any, b: any) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    return NextResponse.json({
      success: true,
      data: {
        _id: assignment._id.toString(),
        title: assignment.title,
        description: assignment.description || "",
        instructions: assignment.instructions || "",
        type: assignment.type || "tugas",
        maxScore: assignment.maxScore || 100,
        dueDate: assignment.dueDate,
        bannerUrl: assignment.bannerUrl,
        bannerColor: courseClass.bannerColor || "blue",
        teacher: {
          _id: assignment.teacherId?._id,
          name: assignment.teacherId?.name || "Guru Pengampu",
          email: assignment.teacherId?.email,
          degree: assignment.teacherId?.degree || assignment.teacherId?.title || "",
        },
        courseClass: {
          _id: courseClass._id,
          name: isStudent
            ? assignment.subjectId?.name || courseClass.subjectId?.name || courseClass.name
            : courseClass.name,
          code: courseClass.code,
          bannerColor: courseClass.bannerColor || "blue",
        },
        subject: {
          _id: assignment.subjectId?._id || courseClass.subjectId?._id,
          name: assignment.subjectId?.name || courseClass.subjectId?.name || courseClass.name,
          category: assignment.subjectId?.category || courseClass.subjectId?.category || "Umum",
        },
        attachments: assignment.attachments || [],
        submissionStatus,
        submission: studentSubmission
          ? {
              _id: studentSubmission._id.toString(),
              status: studentSubmission.status,
              score: studentSubmission.score ?? null,
              feedback: studentSubmission.feedback || null,
              content: studentSubmission.content || "",
              fileUrl: studentSubmission.fileUrl || "",
              attachments: studentSubmission.attachments || [],
              submittedAt: studentSubmission.submittedAt,
              gradedAt: studentSubmission.gradedAt || null,
            }
          : null,
        comments,
        isArchivedClass,
        isReadOnly: isStaff || isArchivedClass,
        isStaffView: isStaff,
        currentUserRole: session.role,
        currentUserId: session.id,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat detail tugas";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
