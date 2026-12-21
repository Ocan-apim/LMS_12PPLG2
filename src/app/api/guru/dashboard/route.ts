/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { syncRombelStudents } from "@/lib/rombel-enrollment";
import { requireRole } from "@/lib/session";
import { CourseClass, Assignment, Quiz, Submission } from "@/models";
import {
  buildGuruCompletedSubmissionQuery,
  buildGuruGradedSubmissionQuery,
  formatDashboardRecentSubmission,
} from "@/lib/guru-dashboard-submissions";

export async function GET() {
  const { session, error } = await requireRole(["guru", "admin"]);
  if (error || !session) return error;

  try {
    await connectDB();

    // Sync any rombel-assigned active classes owned by this teacher
    const prelimClasses = await CourseClass.find({
      teacherId: session.id,
      isActive: true,
      isArchived: { $ne: true },
    })
      .select("classRombelId")
      .lean();
    const rombelIds = Array.from(
      new Set(
        prelimClasses
          .map((c) => (c.classRombelId ? String(c.classRombelId) : ""))
          .filter(Boolean)
      )
    );
    if (rombelIds.length > 0) {
      await Promise.all(rombelIds.map((rid) => syncRombelStudents(rid)));
    }

    // 1. Active Kelas Mapel owned by this teacher
    const classes = await CourseClass.find({
      teacherId: session.id,
      isActive: true,
      isArchived: { $ne: true },
    })
      .populate({
        path: "classRombelId",
        select: "name grade homeroomTeacherId",
        populate: { path: "homeroomTeacherId", select: "name" },
      })
      .select(
        "_id name code enrollmentMethod studentIds classRombelId bannerColor"
      )
      .lean();

    const ownedClassIds = classes.map((c) => c._id);
    const classMap = new Map<string, any>(
      classes.map((c: any) => [String(c._id), c])
    );

    const activeClasses = classes.map((c) => {
      const rombel = c.classRombelId as {
        name?: string;
        grade?: string;
        homeroomTeacherId?: { name?: string };
      } | null;
      const isRombelMethod = c.enrollmentMethod === "rombel";

      return {
        _id: c._id,
        name: c.name,
        code: isRombelMethod ? "" : c.code,
        enrollmentMethod: isRombelMethod ? "rombel" : "invitation",
        rombelName: rombel?.name || null,
        grade: rombel?.name || "10 PPLG 1",
        walasName: rombel?.homeroomTeacherId?.name || "Wali Kelas",
        location: "Gedung D",
        studentCount: Array.isArray(c.studentIds) ? c.studentIds.length : 0,
        bannerColor: c.bannerColor,
      };
    });

    // 2. Assignments & Quizzes scoped strictly to this teacher's owned Kelas Mapel
    const assignmentOrConds: Record<string, unknown>[] = [
      { teacherId: session.id, courseClassId: null },
      { teacherId: session.id, courseClassId: { $exists: false } },
    ];
    if (ownedClassIds.length > 0) {
      assignmentOrConds.unshift({ courseClassId: { $in: ownedClassIds } });
    }

    const [assignments, quizzes] = await Promise.all([
      Assignment.find({
        isArchived: { $ne: true },
        $or: assignmentOrConds,
      })
        .select("_id title type courseClassId quizId maxScore")
        .lean(),
      ownedClassIds.length > 0
        ? Quiz.find({ courseClassId: { $in: ownedClassIds } })
            .select("_id title courseClassId totalPoints maxRawPoints questions")
            .lean()
        : Promise.resolve([]),
    ]);

    const assignmentIds = assignments.map((a) => a._id);
    const quizIds = quizzes.map((q) => q._id);

    const assignmentMap = new Map<string, any>(
      assignments.map((a: any) => [String(a._id), a])
    );
    const quizMap = new Map<string, any>(
      quizzes.map((q: any) => [String(q._id), q])
    );

    const linkedQuizIdSet = new Set<string>();
    for (const a of assignments as any[]) {
      if (a.quizId) linkedQuizIdSet.add(String(a.quizId));
    }
    const standaloneQuizCount = quizzes.filter(
      (q: any) => !linkedQuizIdSet.has(String(q._id))
    ).length;

    // 3. Completed submissions (Assignments + Quizzes, including pending Essay quizzes)
    const completedBaseQuery = buildGuruCompletedSubmissionQuery({
      assignmentIds,
      quizIds,
    });

    let totalTurnedIn = 0;
    let totalGraded = 0;
    let rawRecentSubmissions: any[] = [];

    if (completedBaseQuery) {
      const gradedQuery = buildGuruGradedSubmissionQuery(completedBaseQuery);
      [totalTurnedIn, totalGraded, rawRecentSubmissions] = await Promise.all([
        Submission.countDocuments(completedBaseQuery),
        Submission.countDocuments(gradedQuery),
        Submission.find(completedBaseQuery)
          .populate("studentId", "name nisn")
          .sort({ submittedAt: -1, createdAt: -1 })
          .limit(10)
          .lean(),
      ]);
    }

    const recentSubmissions = rawRecentSubmissions.map((sub: any) => {
      const assignmentDoc = sub.assignmentId
        ? assignmentMap.get(String(sub.assignmentId)) || null
        : null;
      const quizDoc =
        (sub.quizId ? quizMap.get(String(sub.quizId)) : null) ||
        (assignmentDoc?.quizId
          ? quizMap.get(String(assignmentDoc.quizId))
          : null) ||
        (sub.assignmentId ? quizMap.get(String(sub.assignmentId)) : null) ||
        null;

      const resolvedClassId = String(
        sub.courseClassId ||
          assignmentDoc?.courseClassId ||
          quizDoc?.courseClassId ||
          ""
      );
      const courseClassDoc = resolvedClassId
        ? classMap.get(resolvedClassId) || null
        : null;

      return formatDashboardRecentSubmission({
        submission: sub,
        assignmentDoc,
        quizDoc,
        courseClassDoc,
      });
    });

    const pendingCount = Math.max(0, totalTurnedIn - totalGraded);
    const gradingPercentage =
      totalTurnedIn > 0 ? Math.round((totalGraded / totalTurnedIn) * 100) : 100;

    return NextResponse.json(
      {
        success: true,
        data: {
          teacherName: session.name,
          activeClasses,
          totalClasses: activeClasses.length,
          totalAssignments: assignmentIds.length + standaloneQuizCount,
          gradingStats: {
            percentage: gradingPercentage,
            gradedCount: totalGraded,
            pendingCount,
          },
          recentSubmissions,
        },
      },
      {
        headers: {
          "Cache-Control":
            "no-store, no-cache, must-revalidate, proxy-revalidate",
          Pragma: "no-cache",
          Expires: "0",
        },
      }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat dashboard guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
