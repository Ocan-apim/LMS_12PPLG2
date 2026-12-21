import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { Assignment, Quiz, CourseClass, Submission, User } from "@/models";
import { resolveSubmissionScoring, roundScore } from "@/lib/quiz-scoring";

export async function GET(req: Request) {
  const { session, error } = await requireRole(["siswa"]);
  if (error || !session) return error;

  try {
    await connectDB();

    const { searchParams } = new URL(req.url);
    const filterTab = searchParams.get("tab"); // "all", "active", "late", "completed"

    const studentUser: any = await User.findById(session.id).select("classId").lean();
    const studentRombelId = studentUser?.classId;

    // 1. Get all active course classes the student has joined or belongs to by rombel
    const joinedClasses = await CourseClass.find({
      isActive: true,
      isArchived: { $ne: true },
      $or: [
        { studentIds: session.id },
        ...(studentRombelId ? [{ classRombelId: studentRombelId }, { assignedRombelIds: studentRombelId }] : []),
      ],
    })
      .select("_id name bannerColor subjectId teacherId classRombelId")
      .populate("subjectId", "name code category")
      .populate("teacherId", "name email title")
      .lean();

    const joinedClassIds = joinedClasses.map((c) => c._id);
    const classSubjectMap = new Map<string, string>();
    joinedClasses.forEach((c: any) => {
      classSubjectMap.set(String(c._id), c.subjectId?.name || c.name);
    });
    const joinedRombelIds = joinedClasses
      .map((c: any) => c.classRombelId)
      .filter(Boolean);

    if (joinedClassIds.length === 0) {
      return NextResponse.json({
        success: true,
        data: {
          summary: {
            needsAttention: 0,
            dueThisWeek: 0,
            averageScore: 0,
            counts: { all: 0, active: 0, late: 0, completed: 0 },
          },
          assignments: [],
        },
      });
    }

    // 2. Fetch all published assignments for these classes
    const assignments = await Assignment.find({
      $or: [
        { courseClassId: { $in: joinedClassIds } },
        ...(joinedRombelIds.length > 0 ? [{ classId: { $in: joinedRombelIds } }] : []),
      ],
      isArchived: { $ne: true },
      isPublished: true,
      title: { $not: /forum[\s_-]*diskusi/i },
    })
      .populate("courseClassId", "name bannerColor")
      .populate("subjectId", "name code category")
      .populate("teacherId", "name")
      .sort({ dueDate: 1 })
      .lean();

    const linkedQuizIds = new Set(
      assignments
        .map((a: any) => (a.quizId ? String(a.quizId) : null))
        .filter(Boolean) as string[]
    );

    const standaloneQuizzes = await Quiz.find({
      courseClassId: { $in: joinedClassIds },
      isPublished: true,
    })
      .populate("courseClassId", "name bannerColor")
      .populate("teacherId", "name")
      .sort({ dueDate: 1, createdAt: -1 })
      .lean();

    const quizMap = new Map<string, any>();
    standaloneQuizzes.forEach((q: any) => quizMap.set(String(q._id), q));

    const unlinkedQuizzes = standaloneQuizzes.filter(
      (q: any) => !linkedQuizIds.has(String(q._id))
    );

    const assignmentIds = assignments.map((a) => a._id);
    const allQuizIds = [
      ...Array.from(linkedQuizIds).map((id) => new mongoose.Types.ObjectId(id)),
      ...unlinkedQuizzes.map((q: any) => q._id),
    ];

    // 3. Fetch submissions for this student (matching either assignmentId or quizId)
    const studentSubmissions = await Submission.find({
      studentId: session.id,
      $or: [
        ...(assignmentIds.length > 0 ? [{ assignmentId: { $in: assignmentIds } }] : []),
        ...(allQuizIds.length > 0 ? [{ quizId: { $in: allQuizIds } }] : []),
      ],
    }).lean();

    const submissionMap = new Map();
    const quizSubmissionMap = new Map();
    studentSubmissions.forEach((sub: any) => {
      if (sub.assignmentId) submissionMap.set(sub.assignmentId.toString(), sub);
      if (sub.quizId) quizSubmissionMap.set(sub.quizId.toString(), sub);
    });

    // 4. Map each assignment with status, due date formatting, and icon type
    const now = new Date();
    const oneWeekFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    let needsAttentionCount = 0;
    let dueThisWeekCount = 0;
    let gradedScoreSum = 0;
    let gradedCount = 0;

    let allCount = assignments.length + unlinkedQuizzes.length;
    let activeCount = 0;
    let lateCount = 0;
    let completedCount = 0;

    const enrichedAssignments = assignments.map((a: any) => {
      const sub =
        submissionMap.get(a._id.toString()) ||
        (a.quizId ? quizSubmissionMap.get(String(a.quizId)) : undefined);
      const dueDate = a.dueDate ? new Date(a.dueDate) : null;
      const isQuiz = a.type === "kuis" || Boolean(a.quizId);
      const linkedQuizDoc = a.quizId ? quizMap.get(String(a.quizId)) : null;
      const resolved = resolveSubmissionScoring(sub, linkedQuizDoc, a);

      let status: "pending" | "late" | "completed" = "pending";
      let statusDetail = "Pending";
      let scoreStr: string | undefined = undefined;

      if (sub && ["turned_in", "late", "graded"].includes(sub.status)) {
        status = "completed";
        completedCount++;
        if (resolved.isFinalGraded && resolved.normalizedScore !== null) {
          statusDetail = "Graded";
          scoreStr = `${resolved.normalizedScore} / 100`;
          gradedScoreSum += resolved.normalizedScore;
          gradedCount++;
        } else if (resolved.isPendingManual) {
          statusDetail = "Menunggu Penilaian Essay";
        } else {
          statusDetail = sub.status === "late" ? "Submitted (Late)" : "Submitted";
        }
      } else {
        // Not submitted
        if (dueDate && dueDate < now) {
          status = "late";
          statusDetail = "Missing / Overdue";
          lateCount++;
          needsAttentionCount++;
        } else {
          status = "pending";
          statusDetail = "Active";
          activeCount++;
          if (dueDate && dueDate <= oneWeekFromNow && dueDate >= now) {
            dueThisWeekCount++;
          }
        }
      }

      // Friendly due date & due time formatting
      let formattedDueDate = "No due date";
      let formattedDueTime = "";
      if (dueDate) {
        const isTomorrow =
          dueDate.getDate() === now.getDate() + 1 &&
          dueDate.getMonth() === now.getMonth() &&
          dueDate.getFullYear() === now.getFullYear();

        if (isTomorrow) {
          formattedDueDate = "Tomorrow";
        } else {
          formattedDueDate = dueDate.toLocaleDateString("id-ID", {
            day: "numeric",
            month: "long",
            year: "numeric",
          });
        }

        formattedDueTime = dueDate.toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        });
      }

      // Select icon type based on subject or assignment type
      let icon: "file" | "flask" | "flow" | "math" | "code" = "file";
      const subjectName = (a.subjectId?.name || a.courseClassId?.name || "").toLowerCase();
      if (subjectName.includes("pbo") || subjectName.includes("flow")) {
        icon = "flow";
      } else if (subjectName.includes("program") || subjectName.includes("pwpb") || subjectName.includes("rpl") || subjectName.includes("code")) {
        icon = "code";
      } else if (subjectName.includes("ipa") || subjectName.includes("kimia") || subjectName.includes("kik")) {
        icon = "flask";
      } else if (subjectName.includes("matematika") || subjectName.includes("math")) {
        icon = "math";
      }

      const resolvedCourseClassId = String(a.courseClassId?._id || a.courseClassId || "");
      const studentDisplayClassName =
        a.subjectId?.name ||
        classSubjectMap.get(resolvedCourseClassId) ||
        a.courseClassId?.name ||
        "Mata Pelajaran";

      return {
        _id: a._id.toString(),
        quizId: a.quizId ? String(a.quizId) : null,
        title: a.title,
        subject: studentDisplayClassName,
        className: studentDisplayClassName,
        teacherName: a.teacherId?.name || "Guru",
        dueDate: formattedDueDate,
        dueTime: formattedDueTime,
        rawDueDate: a.dueDate,
        status,
        statusDetail,
        score: scoreStr,
        rawScore: resolved.isFinalGraded ? resolved.rawScore : null,
        maxRawScore: resolved.maxRawScore,
        normalizedScore: resolved.isFinalGraded ? resolved.normalizedScore : null,
        provisionalScore: null,
        gradingStatus: resolved.gradingStatus,
        isPendingManual: resolved.isPendingManual,
        maxScore: isQuiz ? 100 : a.maxScore || 100,
        type: isQuiz ? "kuis" : a.type || "tugas",
        href: isQuiz ? `/siswa/quiz/${a.quizId || a._id}` : `/siswa/assignments/${a._id}`,
        icon,
        isSubmitted: Boolean(sub && ["turned_in", "late", "graded"].includes(sub.status)),
        submissionId: sub ? sub._id.toString() : null,
      };
    });

    unlinkedQuizzes.forEach((q: any) => {
      const sub = quizSubmissionMap.get(String(q._id));
      const dueDate = q.dueDate ? new Date(q.dueDate) : null;
      const resolved = resolveSubmissionScoring(sub, q, null);

      let status: "pending" | "late" | "completed" = "pending";
      let statusDetail = "Pending";
      let scoreStr: string | undefined = undefined;

      if (sub && ["turned_in", "late", "graded"].includes(sub.status)) {
        status = "completed";
        completedCount++;
        if (resolved.isFinalGraded && resolved.normalizedScore !== null) {
          statusDetail = "Graded";
          scoreStr = `${resolved.normalizedScore} / 100`;
          gradedScoreSum += resolved.normalizedScore;
          gradedCount++;
        } else if (resolved.isPendingManual) {
          statusDetail = "Menunggu Penilaian Essay";
        } else {
          statusDetail = "Submitted";
        }
      } else {
        if (dueDate && dueDate < now) {
          status = "late";
          statusDetail = "Missing / Overdue";
          lateCount++;
          needsAttentionCount++;
        } else {
          status = "pending";
          statusDetail = "Active";
          activeCount++;
          if (dueDate && dueDate <= oneWeekFromNow && dueDate >= now) {
            dueThisWeekCount++;
          }
        }
      }

      const formattedDueDate = dueDate
        ? dueDate.toLocaleDateString("id-ID", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        : "Tanpa batas waktu";

      const formattedDueTime = dueDate
        ? dueDate.toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
          })
        : "";

      const quizClassIdStr = String(q.courseClassId?._id || q.courseClassId || "");
      const quizDisplaySubject =
        classSubjectMap.get(quizClassIdStr) ||
        q.courseClassId?.name ||
        "Mata Pelajaran";

      enrichedAssignments.push({
        _id: q._id.toString(),
        quizId: q._id.toString(),
        title: q.title,
        subject: quizDisplaySubject,
        className: quizDisplaySubject,
        teacherName: q.teacherId?.name || "Guru",
        dueDate: formattedDueDate,
        dueTime: formattedDueTime,
        rawDueDate: q.dueDate,
        status,
        statusDetail,
        score: scoreStr,
        rawScore: resolved.isFinalGraded ? resolved.rawScore : null,
        maxRawScore: resolved.maxRawScore,
        normalizedScore: resolved.isFinalGraded ? resolved.normalizedScore : null,
        provisionalScore: null,
        gradingStatus: resolved.gradingStatus,
        isPendingManual: resolved.isPendingManual,
        maxScore: 100,
        type: "kuis",
        href: `/siswa/quiz/${q._id}`,
        icon: "file" as const,
        isSubmitted: Boolean(sub && ["turned_in", "late", "graded"].includes(sub.status)),
        submissionId: sub ? sub._id.toString() : null,
      });
    });

    // Calculate Average Score
    const averageScore = gradedCount > 0 ? roundScore(gradedScoreSum / gradedCount) : 0;

    // Filter by tab if requested
    let filteredList = enrichedAssignments;
    if (filterTab && ["active", "late", "completed"].includes(filterTab)) {
      filteredList = enrichedAssignments.filter((a) => a.status === filterTab);
    }

    return NextResponse.json({
      success: true,
      data: {
        summary: {
          needsAttention: needsAttentionCount,
          dueThisWeek: dueThisWeekCount,
          averageScore,
          counts: {
            all: allCount,
            active: activeCount,
            late: lateCount,
            completed: completedCount,
          },
        },
        assignments: filteredList,
      },
    }, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        Pragma: "no-cache",
        Expires: "0",
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat daftar tugas";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
