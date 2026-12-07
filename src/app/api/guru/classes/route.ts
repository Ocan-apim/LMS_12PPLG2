/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  CourseClass,
  Assignment,
  Quiz,
  Material,
  Submission,
} from "@/models";
import {
  getActiveStudentIdsForRombel,
  syncRombelStudents,
} from "@/lib/rombel-enrollment";
import {
  getActiveAcademicYearString,
  getTeacherAssignedSubjectsAndRombels,
  isCourseClassArchived,
  validateGuruMapelClassCreation,
} from "@/lib/teacher-subject-assignments";
import { recordTeacherActivity } from "@/lib/teacher-activity-log";

function generateClassCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 5; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export async function GET(req: Request) {
  const { session, error } = await requireRole([
    "guru",
    "admin",
    "kepsek",
  ]);
  if (error || !session) return error;

  try {
    await connectDB();

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const academicYear = searchParams.get("academicYear") || "";
    const statusParam = searchParams.get("status") || "";
    const archivedParam = searchParams.get("archived") || "";
    const teacherIdParam = searchParams.get("teacherId") || "";

    const wantArchived =
      statusParam === "archived" ||
      archivedParam === "true" ||
      archivedParam === "1";

    const query: Record<string, unknown> = wantArchived
      ? { $or: [{ isActive: false }, { isArchived: true }] }
      : { isActive: true, isArchived: { $ne: true } };

    if (session.role === "guru") {
      query.teacherId = session.id;
    } else if (teacherIdParam && teacherIdParam !== "all") {
      query.teacherId = teacherIdParam;
    }

    if (search) {
      const searchCond = [
        { name: { $regex: search, $options: "i" } },
        { code: { $regex: search, $options: "i" } },
      ];
      if (query.$or) {
        query.$and = [{ $or: query.$or as any }, { $or: searchCond }];
        delete query.$or;
      } else {
        query.$or = searchCond;
      }
    }

    if (academicYear) {
      query.academicYear = academicYear;
    }

    // Sync rombel students ONLY for active classes when requested by Guru
    if (session.role === "guru" && !wantArchived) {
      const preClasses = await CourseClass.find(query)
        .select("classRombelId assignedRombelIds")
        .lean();
      const rombelIdsToSync = new Set<string>();
      for (const pc of preClasses) {
        if (pc.classRombelId) rombelIdsToSync.add(String(pc.classRombelId));
        if (Array.isArray(pc.assignedRombelIds)) {
          for (const rid of pc.assignedRombelIds) {
            if (rid) rombelIdsToSync.add(String(rid));
          }
        }
      }
      if (rombelIdsToSync.size > 0) {
        await Promise.all(
          Array.from(rombelIdsToSync).map((rid) => syncRombelStudents(rid))
        );
      }
    }

    const classes = await CourseClass.find(query)
      .populate({
        path: "subjectId",
        select: "name code category departmentId",
        populate: { path: "departmentId", select: "name code" },
      })
      .populate({
        path: "classRombelId",
        select: "name grade academicYear departmentId",
        populate: { path: "departmentId", select: "name code" },
      })
      .populate("assignedRombelIds", "name grade academicYear")
      .populate("teacherId", "name nip email degree")
      .sort({ archivedAt: -1, updatedAt: -1, createdAt: -1 })
      .lean();

    // Enrich with assignment count, quiz count, material count, submission count, and student count
    const enriched = await Promise.all(
      classes.map(async (cls: any) => {
        const archived = isCourseClassArchived(cls);
        const assignmentFilter: Record<string, unknown> = {
          courseClassId: cls._id,
          title: { $not: /forum[\s_-]*diskusi/i },
          ...(archived ? {} : { isArchived: { $ne: true } }),
        };

        const [assignments, quizzes, materialCount] = await Promise.all([
          Assignment.find(assignmentFilter)
            .select("_id type quizId")
            .lean(),
          Quiz.find({ courseClassId: cls._id }).select("_id").lean(),
          Material.countDocuments({ courseClassId: cls._id }),
        ]);

        const assignIds = assignments.map((a: any) => a._id);
        const quizIds = quizzes.map((q: any) => q._id);

        const linkedQuizIds = new Set<string>();
        let ordinaryAssignmentCount = 0;
        let quizAssignmentCount = 0;
        for (const a of assignments as any[]) {
          if (a.quizId) linkedQuizIds.add(String(a.quizId));
          if (a.type === "kuis" || a.quizId) {
            quizAssignmentCount++;
          } else {
            ordinaryAssignmentCount++;
          }
        }
        const standaloneQuizCount = quizzes.filter(
          (q: any) => !linkedQuizIds.has(String(q._id))
        ).length;
        const totalQuizCount = Math.max(
          quizzes.length,
          quizAssignmentCount + standaloneQuizCount
        );

        const subOrConds: Record<string, unknown>[] = [
          { courseClassId: cls._id },
        ];
        if (assignIds.length > 0) {
          subOrConds.push({ assignmentId: { $in: assignIds } });
        }
        if (quizIds.length > 0) {
          subOrConds.push({ quizId: { $in: quizIds } });
        }

        const [submissionCount, gradedSubmissionCount] = await Promise.all([
          Submission.countDocuments({
            $or: subOrConds,
            status: { $in: ["turned_in", "late", "graded"] },
          }),
          Submission.countDocuments({
            $or: subOrConds,
            status: "graded",
          }),
        ]);

        const effectiveMethod =
          (cls as { enrollmentMethod?: "rombel" | "invitation" })
            .enrollmentMethod || (cls.classRombelId ? "rombel" : "invitation");

        return {
          ...cls,
          isArchived: archived,
          archivedAt: cls.archivedAt || (archived ? cls.updatedAt : null),
          enrollmentMethod: effectiveMethod,
          studentCount: Array.isArray(cls.studentIds)
            ? cls.studentIds.length
            : 0,
          assignmentCount: ordinaryAssignmentCount,
          quizCount: totalQuizCount,
          materialCount,
          submissionCount,
          gradedSubmissionCount,
        };
      })
    );

    const teachingOptions =
      session.role === "guru"
        ? await getTeacherAssignedSubjectsAndRombels(session.id)
        : undefined;

    return NextResponse.json({
      success: true,
      data: enriched,
      ...(teachingOptions ? { teachingOptions } : {}),
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat daftar kelas";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { session, error } = await requireRole(["guru", "admin"]);
  if (error || !session) return error;

  try {
    await connectDB();
    const body = await req.json();

    const {
      subjectId,
      classRombelId,
      assignedRombelIds,
      enrollmentMethod,
      password,
      description,
      academicYear,
      bannerColor = "blue",
    } = body;

    // Strict server-side validation for every Mapel Class creation request (PART 2 Section 5)
    const validation = await validateGuruMapelClassCreation({
      teacherId: session.id,
      userRole: session.role,
      subjectId,
      classRombelId,
      assignedRombelIds,
      password,
    });

    if (!validation.valid) {
      return NextResponse.json(
        {
          success: false,
          message: validation.message || "Validasi pembuatan Kelas Mapel gagal.",
        },
        { status: validation.status }
      );
    }

    const {
      subjectDoc,
      rombelDoc,
      generatedClassroomName,
      cleanPassword,
    } = validation;

    // Generate unique 5-char invitation code so invitation credentials always remain functional
    let code = generateClassCode();
    let exists = await CourseClass.findOne({ code });
    let attempts = 0;
    while (exists && attempts < 10) {
      code = generateClassCode();
      exists = await CourseClass.findOne({ code });
      attempts++;
    }

    // Preserve unified enrollment behavior:
    // All active students belonging to the selected rombel automatically receive access,
    // while the generated invitation code and mandatory password also remain available.
    const method: "rombel" | "invitation" =
      enrollmentMethod === "invitation" ? "invitation" : "rombel";
    const initialStudents = await getActiveStudentIdsForRombel(rombelDoc._id);
    const resolvedAcademicYear =
      academicYear ||
      rombelDoc.academicYear ||
      (await getActiveAcademicYearString());

    const newCourseClass = await CourseClass.create({
      name: generatedClassroomName!,
      code,
      password: cleanPassword,
      enrollmentMethod: method,
      teacherId: session.id,
      subjectId: subjectDoc._id,
      classRombelId: rombelDoc._id,
      assignedRombelIds: [rombelDoc._id],
      description: typeof description === "string" ? description.trim() : "",
      academicYear: resolvedAcademicYear,
      bannerColor,
      studentIds: initialStudents,
      isActive: true,
      isArchived: false,
      archivedAt: null,
      archivedBy: null,
    });

    await syncRombelStudents(rombelDoc._id);

    await recordTeacherActivity({
      teacherId: session.id,
      teacherName: session.name,
      activityType: "create_class",
      recordType: "course_class",
      recordId: newCourseClass._id,
      recordTitle: newCourseClass.name,
      courseClassId: newCourseClass._id,
      courseClassName: newCourseClass.name,
      subjectId: subjectDoc._id,
      subjectName: subjectDoc.name,
      rombelId: rombelDoc._id,
      rombelName: rombelDoc.name,
      academicYear: resolvedAcademicYear,
      description: `Membuat kelas mapel "${newCourseClass.name}" (${subjectDoc.name} - ${rombelDoc.name})`,
    });

    const populated = await CourseClass.findById(newCourseClass._id)
      .populate({
        path: "subjectId",
        select: "name code category departmentId",
        populate: { path: "departmentId", select: "name code" },
      })
      .populate("classRombelId", "name grade academicYear")
      .populate("assignedRombelIds", "name grade academicYear")
      .populate("teacherId", "name nip degree")
      .lean();

    return NextResponse.json(
      {
        success: true,
        message: "Kelas berhasil dibuat",
        data: populated,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal membuat kelas baru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
