import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { User, CourseClass, AcademicAssignment } from "@/models";
import { checkSubjectRombelMajorCompatibility } from "@/lib/teacher-subject-assignments";

export async function GET(req: NextRequest) {
  const { session, error } = await requireRole(["kurikulum", "kepsek", "admin"]);
  if (error || !session) return error;

  try {
    await connectDB();

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";
    const statusParam = searchParams.get("status");

    // Filter guru
    const query: Record<string, any> = { role: "guru" };
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { nip: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }

    if (statusParam === "active") {
      query.isActive = { $ne: false };
    } else if (statusParam === "inactive") {
      query.isActive = false;
    }

    // Fetch teachers with subjects populated
    const teachers: any[] = await User.find(query)
      .select("-password")
      .populate({
        path: "subjects",
        select: "name code category departmentId isActive",
        populate: { path: "departmentId", select: "name code" },
      })
      .sort({ name: 1 })
      .lean();

    const teacherIds = teachers.map((t) => t._id);

    // Fetch CourseClass and AcademicAssignment taught by these teachers
    const [courseClasses, academicAssignments]: [any[], any[]] =
      await Promise.all([
        CourseClass.find({
          teacherId: { $in: teacherIds },
          isActive: true,
        })
          .populate("subjectId", "name code")
          .lean(),
        AcademicAssignment.find({
          teacherId: { $in: teacherIds },
          isActive: true,
        })
          .populate({
            path: "subjectId",
            select: "name code category departmentId isActive",
            populate: { path: "departmentId", select: "name code" },
          })
          .populate({
            path: "classId",
            select: "name grade departmentId isActive",
            populate: { path: "departmentId", select: "name code" },
          })
          .lean(),
      ]);

    // Group course classes by teacherId
    const teacherClassMap = new Map<string, any[]>();
    for (const cc of courseClasses) {
      const tId = String(cc.teacherId);
      if (!teacherClassMap.has(tId)) {
        teacherClassMap.set(tId, []);
      }
      teacherClassMap.get(tId)!.push(cc);
    }

    // Group academic assignments by teacherId
    const teacherAAMap = new Map<string, any[]>();
    for (const aa of academicAssignments) {
      if (!aa.teacherId || !aa.subjectId || !aa.classId) continue;
      if (aa.subjectId.isActive === false || aa.classId.isActive === false)
        continue;
      const tId = String(aa.teacherId);
      if (!teacherAAMap.has(tId)) {
        teacherAAMap.set(tId, []);
      }
      teacherAAMap.get(tId)!.push(aa);
    }

    const result = teachers.map((t) => {
      const taughtClasses = teacherClassMap.get(String(t._id)) || [];
      const teacherAAs = teacherAAMap.get(String(t._id)) || [];
      const classCount = taughtClasses.length;
      // Teaching load: count of active classes taught
      const teachingLoad = classCount;

      const subjectMap = new Map<
        string,
        {
          subjectId: string;
          subject: any;
          rombels: Array<{ _id: string; name: string; grade: string }>;
        }
      >();

      // Extract subject names from assigned subjects, academic assignments, and taught classes
      const subjectNames = new Set<string>();
      if (Array.isArray(t.subjects)) {
        t.subjects.forEach((s: any) => {
          if (s?._id && s.isActive !== false) {
            subjectNames.add(s.name);
            subjectMap.set(String(s._id), {
              subjectId: String(s._id),
              subject: s,
              rombels: [],
            });
          }
        });
      }
      teacherAAs.forEach((aa: any) => {
        const sid = String(aa.subjectId._id);
        subjectNames.add(aa.subjectId.name);
        if (!subjectMap.has(sid)) {
          subjectMap.set(sid, {
            subjectId: sid,
            subject: aa.subjectId,
            rombels: [],
          });
        }
        const entry = subjectMap.get(sid)!;
        const compat = checkSubjectRombelMajorCompatibility(
          aa.subjectId,
          aa.classId
        );
        if (
          compat.eligible &&
          !entry.rombels.some((r) => r._id === String(aa.classId._id))
        ) {
          entry.rombels.push({
            _id: String(aa.classId._id),
            name: aa.classId.name,
            grade: aa.classId.grade,
          });
        }
      });
      taughtClasses.forEach((cc: any) => {
        if (cc.subjectId?.name) subjectNames.add(cc.subjectId.name);
      });

      return {
        id: String(t._id),
        name: t.name,
        degree: t.degree || null,
        nip: t.nip || null,
        email: t.email,
        photoUrl: t.photoUrl || null,
        subjects: Array.from(subjectNames),
        subjectAssignments: Array.from(subjectMap.values()),
        teachingLoad,
        classCount,
        isActive: t.isActive !== false,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        teachers: result,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat data guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
