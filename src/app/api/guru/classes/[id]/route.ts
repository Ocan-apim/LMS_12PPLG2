/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  CourseClass,
  ClassModel,
  Assignment,
  Submission,
  ClassPost,
  Material,
  Quiz,
  User,
  Subject,
  AcademicAssignment,
} from "@/models";
import {
  syncRombelStudents,
  getActiveStudentsForRombelDetailed,
  calculateCourseEnrollmentCompleteness,
} from "@/lib/rombel-enrollment";
import {
  analyzeCourseClassRecords,
  deleteCourseClassAndAllRecords,
} from "@/lib/teacher-class-cleanup";
import {
  checkSubjectRombelMajorCompatibility,
  getActiveAcademicYearString,
  isCourseClassArchived,
} from "@/lib/teacher-subject-assignments";
import { recordTeacherActivity } from "@/lib/teacher-activity-log";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_req: Request, context: RouteContext) {
  const { session, error } = await requireRole([
    "guru",
    "admin",
    "kepsek",
  ]);
  if (error || !session) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const preClass: any = await CourseClass.findById(id)
      .select(
        "classRombelId assignedRombelIds teacherId enrollmentMethod isActive isArchived"
      )
      .lean();
    if (!preClass) {
      return NextResponse.json(
        { success: false, message: "Kelas tidak ditemukan" },
        { status: 404 }
      );
    }

    const isArchived = isCourseClassArchived(preClass);

    // Only auto-sync rombel students if the logged-in teacher owns this class, it is ACTIVE, and enrollmentMethod === "rombel".
    // Never mutate enrollments on archived classes or during Admin/Kepsek/Kurikulum monitoring.
    if (
      !isArchived &&
      session.role === "guru" &&
      preClass.enrollmentMethod === "rombel" &&
      String(preClass.teacherId) === session.id
    ) {
      const rombelToSync =
        preClass.classRombelId ||
        (Array.isArray(preClass.assignedRombelIds) &&
          preClass.assignedRombelIds[0]);
      if (rombelToSync) {
        await syncRombelStudents(String(rombelToSync));
      }
    }

    const courseClass: any = await CourseClass.findById(id)
      .populate({
        path: "subjectId",
        select: "name code category departmentId",
        populate: { path: "departmentId", select: "name code" },
      })
      .populate("classRombelId", "name grade academicYear maxCapacity")
      .populate("assignedRombelIds", "name grade academicYear maxCapacity")
      .populate("teacherId", "name email nip degree")
      .populate("studentIds", "name email nis nisn gender photoUrl")
      .lean();

    if (!courseClass) {
      return NextResponse.json(
        { success: false, message: "Kelas tidak ditemukan" },
        { status: 404 }
      );
    }

    // Verify ownership if guru
    if (
      session.role === "guru" &&
      String(
        (courseClass.teacherId as { _id?: unknown })?._id ||
          courseClass.teacherId
      ) !== session.id
    ) {
      return NextResponse.json(
        { success: false, message: "Anda tidak memiliki akses ke kelas ini" },
        { status: 403 }
      );
    }

    // Fetch assignments for this course class (if archived class, include all historical assignments)
    const assignmentQuery: Record<string, unknown> = {
      courseClassId: id,
      title: { $not: /forum[\s_-]*diskusi/i },
      ...(isArchived ? {} : { isArchived: { $ne: true } }),
    };

    const assignments = await Assignment.find(assignmentQuery)
      .sort({ createdAt: -1 })
      .lean();

    // Enrich assignments with submission stats
    const totalStudents = Array.isArray(courseClass.studentIds)
      ? courseClass.studentIds.length
      : 0;

    const enrichedAssignments = await Promise.all(
      assignments.map(async (asg) => {
        const submissions = await Submission.find({ assignmentId: asg._id })
          .select("status score")
          .lean();

        const submittedCount = submissions.length;
        const gradedCount = submissions.filter(
          (s) => s.status === "graded"
        ).length;

        return {
          ...asg,
          totalStudents,
          submittedCount,
          gradedCount,
        };
      })
    );

    // Fetch posts / stream items
    const posts = await ClassPost.find({ courseClassId: id })
      .populate("teacherId", "name degree")
      .sort({ isPinned: -1, createdAt: -1 })
      .lean();

    // Fetch materials
    const materials = await Material.find({ courseClassId: id })
      .sort({ createdAt: -1 })
      .lean();

    // Fetch quizzes (Ulangan Harian) for this courseClass
    const quizzes = await Quiz.find({ courseClassId: id })
      .sort({ createdAt: -1 })
      .lean();

    const enrichedQuizzes = await Promise.all(
      quizzes.map(async (q) => {
        const submissions = await Submission.find({ quizId: q._id })
          .select("status score")
          .lean();

        return {
          ...q,
          totalStudents,
          submittedCount: submissions.length,
        };
      })
    );

    const effectiveMethod =
      (courseClass as any).enrollmentMethod ||
      (courseClass.classRombelId ? "rombel" : "invitation");

    const rombelObj: any = courseClass.classRombelId;
    const rombelIdStr = rombelObj ? String(rombelObj._id || rombelObj) : null;
    const rombelNameStr = rombelObj?.name || "-";

    const activeRombelStudents = rombelIdStr
      ? await getActiveStudentsForRombelDetailed(rombelIdStr, rombelNameStr)
      : [];
    const enrollmentMonitoring = calculateCourseEnrollmentCompleteness(
      courseClass,
      activeRombelStudents,
      rombelNameStr
    );

    return NextResponse.json({
      success: true,
      data: {
        ...courseClass,
        isArchived,
        archivedAt:
          courseClass.archivedAt || (isArchived ? courseClass.updatedAt : null),
        isReadOnly:
          isArchived || ["kurikulum", "kepsek"].includes(session.role),
        enrollmentMethod: effectiveMethod,
        assignments: enrichedAssignments,
        quizzes: enrichedQuizzes,
        posts,
        materials,
        enrollmentMonitoring,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat detail kelas";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PUT(req: Request, context: RouteContext) {
  const { session, error } = await requireRole(["guru", "admin"]);
  if (error || !session) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const existingClass = await CourseClass.findById(id);
    if (!existingClass) {
      return NextResponse.json(
        { success: false, message: "Kelas tidak ditemukan" },
        { status: 404 }
      );
    }

    if (
      session.role === "guru" &&
      String(existingClass.teacherId) !== session.id
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Anda tidak memiliki izin mengubah kelas ini",
        },
        { status: 403 }
      );
    }

    // Archived classrooms are strictly read-only
    if (isCourseClassArchived(existingClass)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Kelas yang telah diarsipkan bersifat baca-saja dan tidak dapat diubah.",
        },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      name,
      description,
      password,
      bannerColor,
      sharedFiles,
      classRombelId,
      assignedRombelIds,
      subjectId,
    } = body;

    // Enforce strict immutability of subjectId once assigned (PART 2 Section 5)
    const existingSubjectId = existingClass.subjectId
      ? String(existingClass.subjectId)
      : null;

    if (subjectId !== undefined) {
      const requestedSubjectId =
        typeof subjectId === "string" && subjectId.trim()
          ? subjectId.trim()
          : "";
      if (existingSubjectId) {
        if (!requestedSubjectId || requestedSubjectId !== existingSubjectId) {
          return NextResponse.json(
            {
              success: false,
              message:
                "Mata pelajaran kelas sudah ditetapkan dan tidak dapat diubah setelah pembuatan.",
            },
            { status: 400 }
          );
        }
      } else {
        // Legacy class without subjectId: only Admin can perform one-time subject assignment
        if (session.role !== "admin") {
          return NextResponse.json(
            {
              success: false,
              message:
                "Guru tidak diizinkan mengubah mata pelajaran Kelas Mapel setelah pembuatan.",
            },
            { status: 403 }
          );
        }
        if (
          !requestedSubjectId ||
          !mongoose.Types.ObjectId.isValid(requestedSubjectId)
        ) {
          return NextResponse.json(
            { success: false, message: "ID Mata Pelajaran tidak valid" },
            { status: 400 }
          );
        }
        const targetSub = await Subject.findOne({
          _id: requestedSubjectId,
          isActive: true,
        });
        if (!targetSub) {
          return NextResponse.json(
            {
              success: false,
              message: "Mata pelajaran tidak ditemukan atau tidak aktif",
            },
            { status: 404 }
          );
        }
        existingClass.subjectId = targetSub._id;
      }
    }

    // Enforce strict immutability of classRombelId once assigned
    const existingRombelId = existingClass.classRombelId
      ? String(existingClass.classRombelId)
      : null;

    if (classRombelId !== undefined || assignedRombelIds !== undefined) {
      if (
        Array.isArray(classRombelId) ||
        (Array.isArray(assignedRombelIds) && assignedRombelIds.length > 1)
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Setiap Kelas Mapel hanya boleh ditetapkan ke tepat 1 Rombel",
          },
          { status: 400 }
        );
      }

      const requestedRombelId =
        typeof classRombelId === "string" && classRombelId.trim()
          ? classRombelId.trim()
          : Array.isArray(assignedRombelIds) &&
            assignedRombelIds.length === 1 &&
            assignedRombelIds[0]
          ? String(assignedRombelIds[0]).trim()
          : "";

      if (existingRombelId) {
        // Already assigned -> immutable! Reject any attempt to change or clear it
        if (!requestedRombelId || requestedRombelId !== existingRombelId) {
          return NextResponse.json(
            {
              success: false,
              message:
                "Rombel kelas sudah ditetapkan dan bersifat permanen (tidak dapat diubah setelah pembuatan).",
            },
            { status: 400 }
          );
        }
      } else {
        // Legacy Mapel Class without a rombel: controlled one-time assignment allowed ONLY by Admin
        if (session.role !== "admin") {
          return NextResponse.json(
            {
              success: false,
              message:
                "Hanya Admin yang dapat menetapkan Rombel satu kali pada Kelas Mapel lama (legacy).",
            },
            { status: 403 }
          );
        }

        if (
          !requestedRombelId ||
          !mongoose.Types.ObjectId.isValid(requestedRombelId)
        ) {
          return NextResponse.json(
            {
              success: false,
              message: "ID Rombel tidak valid untuk penetapan satu kali",
            },
            { status: 400 }
          );
        }

        const targetRombel = await ClassModel.findOne({
          _id: requestedRombelId,
          isActive: true,
        });
        if (!targetRombel) {
          return NextResponse.json(
            {
              success: false,
              message: "Rombel tujuan tidak ditemukan atau tidak aktif",
            },
            { status: 404 }
          );
        }

        existingClass.classRombelId = targetRombel._id;
        existingClass.assignedRombelIds = [targetRombel._id];
        existingClass.name = targetRombel.name;
      }
    }

    // Do not allow Guru to manually customize the classroom name away from the assigned rombel name
    if (name !== undefined && String(name).trim() !== existingClass.name) {
      if (session.role === "guru") {
        return NextResponse.json(
          {
            success: false,
            message:
              "Nama Kelas Mapel dibuat otomatis berdasarkan Rombel dan tidak dapat dikustomisasi secara manual.",
          },
          { status: 400 }
        );
      }
    }

    if (description !== undefined)
      existingClass.description = String(description).trim();
    if (password !== undefined && String(password).trim()) {
      existingClass.password = String(password).trim();
    }
    if (bannerColor) existingClass.bannerColor = bannerColor;
    if (Array.isArray(sharedFiles)) existingClass.sharedFiles = sharedFiles;

    await existingClass.save();

    const updated = await CourseClass.findById(id)
      .populate("subjectId", "name code category")
      .populate("classRombelId", "name grade academicYear")
      .populate("assignedRombelIds", "name grade academicYear")
      .populate("teacherId", "name email nip degree")
      .lean();

    return NextResponse.json({
      success: true,
      message: "Kelas berhasil diperbarui",
      data: updated,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui kelas";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

/**
 * PATCH /api/guru/classes/[id]
 * Handles archiving (`action: "archive"`) and restoring (`action: "restore"`) a Mapel Class.
 * Only Admin can restore an archived Mapel Class.
 */
export async function PATCH(req: Request, context: RouteContext) {
  const { session, error } = await requireRole(["admin", "guru"]);
  if (error || !session) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const existingClass = await CourseClass.findById(id);
    if (!existingClass) {
      return NextResponse.json(
        { success: false, message: "Kelas Mapel tidak ditemukan" },
        { status: 404 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = body.action || "archive";

    if (action === "archive") {
      if (
        session.role === "guru" &&
        String(existingClass.teacherId) !== session.id
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Anda tidak memiliki izin mengarsipkan kelas ini",
          },
          { status: 403 }
        );
      }

      if (isCourseClassArchived(existingClass)) {
        return NextResponse.json(
          {
            success: false,
            message: "Kelas Mapel ini sudah berada dalam status arsip.",
          },
          { status: 400 }
        );
      }

      const now = new Date();
      existingClass.isActive = false;
      existingClass.isArchived = true;
      existingClass.archivedAt = now;
      existingClass.archivedBy = new mongoose.Types.ObjectId(session.id);
      if (typeof body.reason === "string" && body.reason.trim()) {
        existingClass.archivedReason = body.reason.trim();
      }
      await existingClass.save();

      const populated = await CourseClass.findById(id)
        .populate("subjectId", "name code category")
        .populate("classRombelId", "name grade academicYear")
        .populate("teacherId", "name email nip degree")
        .lean();

      return NextResponse.json({
        success: true,
        action: "archived",
        message: `Kelas Mapel "${existingClass.name}" berhasil diarsipkan beserta seluruh riwayat akademiknya.`,
        data: populated,
      });
    }

    if (action === "restore") {
      // Only Admin can restore archived classrooms (PART 3 Section 4 & PART 4)
      if (session.role !== "admin") {
        return NextResponse.json(
          {
            success: false,
            message:
              "Akses ditolak: Hanya Admin yang dapat memulihkan Kelas Mapel dari arsip.",
          },
          { status: 403 }
        );
      }

      if (!isCourseClassArchived(existingClass)) {
        return NextResponse.json(
          {
            success: false,
            message: "Kelas Mapel ini sudah berstatus aktif.",
          },
          { status: 400 }
        );
      }

      // Validate underlying teacher, subject, and rombel records still exist and are active
      const [teacherDoc, subjectDoc, rombelDoc] = await Promise.all([
        existingClass.teacherId
          ? User.findOne({
              _id: existingClass.teacherId,
              role: "guru",
              isActive: true,
            }).lean()
          : null,
        existingClass.subjectId
          ? Subject.findOne({
              _id: existingClass.subjectId,
              isActive: true,
            })
              .populate("departmentId", "name code")
              .lean()
          : null,
        existingClass.classRombelId
          ? ClassModel.findOne({
              _id: existingClass.classRombelId,
              isActive: true,
            })
              .populate("departmentId", "name code")
              .lean()
          : null,
      ]);

      if (!teacherDoc) {
        return NextResponse.json(
          {
            success: false,
            code: "RESTORE_CONFLICT_TEACHER_MISSING",
            message:
              "Tidak dapat memulihkan kelas: Akun Guru pengampu sudah tidak ditemukan atau tidak aktif di sistem.",
          },
          { status: 409 }
        );
      }

      if (!subjectDoc) {
        return NextResponse.json(
          {
            success: false,
            code: "RESTORE_CONFLICT_SUBJECT_MISSING",
            message:
              "Tidak dapat memulihkan kelas: Mata pelajaran terkait sudah tidak ditemukan atau tidak aktif di sistem.",
          },
          { status: 409 }
        );
      }

      if (!rombelDoc) {
        return NextResponse.json(
          {
            success: false,
            code: "RESTORE_CONFLICT_ROMBEL_MISSING",
            message:
              "Tidak dapat memulihkan kelas: Rombel terkait sudah tidak ditemukan atau tidak aktif di sistem.",
          },
          { status: 409 }
        );
      }

      // Check major compatibility
      const majorCompat = checkSubjectRombelMajorCompatibility(
        subjectDoc,
        rombelDoc
      );
      if (!majorCompat.eligible) {
        return NextResponse.json(
          {
            success: false,
            code: "RESTORE_CONFLICT_MAJOR_MISMATCH",
            message: `Tidak dapat memulihkan kelas: ${majorCompat.message}`,
          },
          { status: 409 }
        );
      }

      // Check if an active classroom already exists for the same (teacherId, subjectId, classRombelId)
      const conflictingActiveClass = await CourseClass.findOne({
        _id: { $ne: existingClass._id },
        teacherId: (teacherDoc as any)._id,
        subjectId: (subjectDoc as any)._id,
        classRombelId: (rombelDoc as any)._id,
        isActive: true,
        isArchived: { $ne: true },
      }).lean();

      if (conflictingActiveClass) {
        return NextResponse.json(
          {
            success: false,
            code: "RESTORE_CONFLICT_DUPLICATE_ACTIVE",
            message: `Tidak dapat memulihkan kelas: Sudah ada Kelas Mapel aktif untuk Guru "${(teacherDoc as any).name}", Mata Pelajaran "${(subjectDoc as any).name}", dan Rombel "${(rombelDoc as any).name}".`,
          },
          { status: 409 }
        );
      }

      // Restore classroom to active status while preserving all historical data & relationships
      existingClass.isActive = true;
      existingClass.isArchived = false;
      existingClass.archivedAt = null;
      existingClass.archivedBy = null;
      await existingClass.save();

      // Also restore any assignments/quizzes in this classroom that were marked archived/unpublished during teacher-deletion or legacy archiving
      await Promise.all([
        Assignment.updateMany(
          {
            courseClassId: existingClass._id,
            title: { $not: /forum[\s_-]*diskusi/i },
          },
          { $set: { isArchived: false, isPublished: true } }
        ),
        Quiz.updateMany(
          { courseClassId: existingClass._id },
          { $set: { isPublished: true } }
        ),
        // Ensure teacher-subject-rombel assignment exists so system constraints remain consistent
        User.findByIdAndUpdate((teacherDoc as any)._id, {
          $addToSet: { subjects: (subjectDoc as any)._id },
        }),
        Subject.findByIdAndUpdate((subjectDoc as any)._id, {
          $addToSet: { teacherIds: (teacherDoc as any)._id },
        }),
        AcademicAssignment.findOneAndUpdate(
          {
            teacherId: (teacherDoc as any)._id,
            subjectId: (subjectDoc as any)._id,
            classId: (rombelDoc as any)._id,
          },
          {
            $setOnInsert: {
              academicYear:
                existingClass.academicYear ||
                (await getActiveAcademicYearString()),
            },
            $set: { isActive: true },
          },
          { upsert: true }
        ),
      ]);

      const restored = await CourseClass.findById(id)
        .populate("subjectId", "name code category")
        .populate("classRombelId", "name grade academicYear")
        .populate("teacherId", "name email nip degree")
        .lean();

      return NextResponse.json({
        success: true,
        action: "restored",
        message: `Kelas Mapel "${existingClass.name}" (${(subjectDoc as any).name}) berhasil dipulihkan ke daftar Kelas Aktif beserta seluruh riwayat akademiknya.`,
        data: restored,
      });
    }

    return NextResponse.json(
      { success: false, message: "Aksi tidak dikenali" },
      { status: 400 }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memproses status arsip kelas";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  const { session, error } = await requireRole(["guru", "admin"]);
  if (error || !session) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const existingClass = await CourseClass.findById(id);
    if (!existingClass) {
      return NextResponse.json(
        { success: false, message: "Kelas tidak ditemukan" },
        { status: 404 }
      );
    }

    if (
      session.role === "guru" &&
      String(existingClass.teacherId) !== session.id
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Anda tidak memiliki izin menghapus kelas ini",
        },
        { status: 403 }
      );
    }

    const url = new URL(req.url);
    let permanentFlag =
      url.searchParams.get("permanent") === "true" ||
      url.searchParams.get("permanent") === "1";
    let archiveFlag =
      url.searchParams.get("archive") === "true" ||
      url.searchParams.get("archive") === "1";

    if (!permanentFlag && !archiveFlag) {
      try {
        const body = await req.json();
        if (body?.permanent === true || body?.action === "permanent_delete") {
          permanentFlag = true;
        }
        if (body?.archive === true || body?.action === "archive") {
          archiveFlag = true;
        }
      } catch {
        // ignore empty body
      }
    }

    const isAlreadyArchived = isCourseClassArchived(existingClass);
    const analysis = await analyzeCourseClassRecords(existingClass);

    // Only Admin can permanently delete an archived classroom, or permanently delete a classroom with meaningful academic history
    if (isAlreadyArchived || permanentFlag) {
      if (session.role !== "admin") {
        return NextResponse.json(
          {
            success: false,
            message:
              "Akses ditolak: Hanya Admin yang dapat menghapus permanen Kelas Mapel.",
          },
          { status: 403 }
        );
      }
    }

    if (isAlreadyArchived && !permanentFlag) {
      return NextResponse.json(
        {
          success: false,
          code: "CONFIRM_PERMANENT_DELETE_REQUIRED",
          message:
            "Kelas yang telah diarsipkan memerlukan konfirmasi penghapusan permanen secara eksplisit oleh Admin.",
          analysis,
        },
        { status: 400 }
      );
    }

    // PART 3 Section 5: For active classes containing meaningful academic history, default to archiving
    // unless Admin explicitly requested permanent deletion (`permanentFlag === true`).
    if (
      !isAlreadyArchived &&
      (archiveFlag || (analysis.hasMeaningfulHistoricalRecords && !permanentFlag))
    ) {
      const now = new Date();
      existingClass.isActive = false;
      existingClass.isArchived = true;
      existingClass.archivedAt = now;
      existingClass.archivedBy = new mongoose.Types.ObjectId(session.id);
      await existingClass.save();

      await recordTeacherActivity({
        teacherId: session.role === "guru" ? session.id : existingClass.teacherId,
        teacherName: session.role === "guru" ? session.name : undefined,
        activityType: "archive_class",
        recordType: "course_class",
        recordId: existingClass._id,
        recordTitle: existingClass.name,
        courseClassId: existingClass._id,
        courseClassName: existingClass.name,
        subjectId: existingClass.subjectId || undefined,
        rombelId: existingClass.classRombelId || undefined,
        academicYear: existingClass.academicYear || "",
        description: `Mengarsipkan kelas "${existingClass.name}"`,
        metadata: { archivedByRole: session.role },
      });

      return NextResponse.json({
        success: true,
        action: "archived",
        message: `Kelas Mapel "${existingClass.name}" memiliki riwayat akademik siswa dan telah diarsipkan ke Kelas Arsip agar data nilai serta submisi tetap terlindungi.`,
        data: {
          archivedClassId: id,
          archivedClassName: existingClass.name,
          archivedAt: now,
          analysis,
        },
      });
    }

    const className = existingClass.name;
    const deletedCounts = await deleteCourseClassAndAllRecords(id);

    return NextResponse.json({
      success: true,
      action: "deleted",
      message: `Kelas Mapel "${className}" beserta seluruh konten kelas terkait berhasil dihapus secara permanen.`,
      data: {
        deletedClassId: id,
        deletedClassName: className,
        ...deletedCounts,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus kelas";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
