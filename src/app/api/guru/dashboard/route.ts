import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { syncRombelStudents } from "@/lib/rombel-enrollment";
import { requireRole } from "@/lib/session";
import { CourseClass, Assignment, Submission } from "@/models";

export async function GET() {
  const { session, error } = await requireRole(["guru", "admin"]);
  if (error || !session) return error;

  try {
    await connectDB();

    // Sync any rombel-assigned classes owned by this teacher
    const prelimClasses = await CourseClass.find({
      teacherId: session.id,
      isActive: true,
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

    // 1 & 2. Classes created by teacher and their assignments (independent queries)
    const [classes, assignments] = await Promise.all([
      CourseClass.find({
        teacherId: session.id,
        isActive: true,
      })
        .populate({
          path: "classRombelId",
          select: "name grade homeroomTeacherId",
          populate: { path: "homeroomTeacherId", select: "name" },
        })
        .select(
          "_id name code enrollmentMethod studentIds classRombelId bannerColor"
        )
        .lean(),
      Assignment.find({ teacherId: session.id }).select("_id").lean(),
    ]);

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

    const assignmentIds = assignments.map((a) => a._id);

    // 3. Submissions statistics
    const [totalTurnedIn, totalGraded, recentSubmissions] = await Promise.all([
      Submission.countDocuments({
        assignmentId: { $in: assignmentIds },
        status: { $in: ["turned_in", "late", "graded"] },
      }),
      Submission.countDocuments({
        assignmentId: { $in: assignmentIds },
        status: "graded",
      }),
      Submission.find({ assignmentId: { $in: assignmentIds } })
        .populate("studentId", "name nisn")
        .populate("assignmentId", "title courseClassId")
        .sort({ submittedAt: -1 })
        .limit(5)
        .lean(),
    ]);

    const pendingCount = Math.max(0, totalTurnedIn - totalGraded);
    const gradingPercentage = totalTurnedIn > 0 ? Math.round((totalGraded / totalTurnedIn) * 100) : 100;

    return NextResponse.json({
      success: true,
      data: {
        teacherName: session.name,
        activeClasses,
        totalClasses: activeClasses.length,
        totalAssignments: assignmentIds.length,
        gradingStats: {
          percentage: gradingPercentage,
          gradedCount: totalGraded,
          pendingCount,
        },
        recentSubmissions,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat dashboard guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
