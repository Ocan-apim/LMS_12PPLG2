/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  User,
  Subject,
  ClassModel,
  Department,
  AcademicAssignment,
} from "@/models";
import {
  checkSubjectRombelMajorCompatibility,
  getActiveAcademicYearString,
} from "@/lib/teacher-subject-assignments";

export async function GET(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";
    const subjectIdFilter = searchParams.get("subjectId");

    const teacherQuery: Record<string, unknown> = {
      role: "guru",
      isActive: true,
    };

    if (search) {
      teacherQuery.$or = [
        { name: { $regex: search, $options: "i" } },
        { kodeGuru: { $regex: search, $options: "i" } },
        { nip: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { loginUsername: { $regex: search, $options: "i" } },
      ];
    }

    const activeAcademicYear = await getActiveAcademicYearString();
    const aaQuery: Record<string, unknown> = { isActive: true };
    if (activeAcademicYear) {
      aaQuery.academicYear = activeAcademicYear;
    }

    const [
      teachers,
      subjects,
      rombels,
      departments,
      allAssignments,
    ] = await Promise.all([
      User.find(teacherQuery)
        .populate({
          path: "subjects",
          select: "name code category departmentId isActive",
          populate: { path: "departmentId", select: "name code" },
        })
        .populate("homeroomClassId", "name grade")
        .sort({ name: 1 })
        .select("-password")
        .lean(),
      Subject.find({ isActive: true })
        .populate("departmentId", "name code")
        .sort({ category: 1, name: 1 })
        .lean(),
      ClassModel.find({ isActive: true })
        .populate("departmentId", "name code")
        .sort({ grade: 1, name: 1 })
        .lean(),
      Department.find().sort({ name: 1 }).lean(),
      AcademicAssignment.find(aaQuery)
        .populate("teacherId", "name nip degree role isActive")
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

    const assignmentsByTeacherId = new Map<string, any[]>();
    const rombelOwnership: Record<
      string,
      { teacherId: string; teacherName: string; assignmentId: string }
    > = {};

    for (const aa of allAssignments as any[]) {
      if (!aa.teacherId || !aa.subjectId || !aa.classId) continue;
      if (
        aa.teacherId.role !== "guru" ||
        aa.teacherId.isActive === false ||
        aa.subjectId.isActive === false ||
        aa.classId.isActive === false
      ) {
        continue;
      }

      const tid = String(aa.teacherId._id);
      const sid = String(aa.subjectId._id);
      const cid = String(aa.classId._id);

      if (!assignmentsByTeacherId.has(tid)) {
        assignmentsByTeacherId.set(tid, []);
      }
      assignmentsByTeacherId.get(tid)!.push(aa);

      const ownerKey = `${sid}__${cid}`;
      if (!rombelOwnership[ownerKey]) {
        rombelOwnership[ownerKey] = {
          teacherId: tid,
          teacherName: aa.teacherId.name || "Guru",
          assignmentId: String(aa._id),
        };
      }
    }

    let formattedTeachers = (teachers as any[]).map((t) => {
      const teacherAAs = assignmentsByTeacherId.get(String(t._id)) || [];

      const subjectMap = new Map<
        string,
        {
          subjectId: string;
          subject: any;
          rombels: Array<{
            _id: string;
            name: string;
            grade: string;
            departmentId?: any;
            assignmentId: string;
          }>;
        }
      >();

      for (const s of t.subjects || []) {
        if (s && s._id && s.isActive !== false) {
          subjectMap.set(String(s._id), {
            subjectId: String(s._id),
            subject: s,
            rombels: [],
          });
        }
      }

      for (const aa of teacherAAs) {
        const sid = String(aa.subjectId._id);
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
            departmentId: aa.classId.departmentId || null,
            assignmentId: String(aa._id),
          });
        }
      }

      const subjectAssignments = Array.from(subjectMap.values());
      const mergedSubjects = subjectAssignments.map((sa) => sa.subject);

      return {
        _id: String(t._id),
        name: t.name,
        kodeGuru: t.kodeGuru || null,
        email: t.email,
        nip: t.nip || null,
        degree: t.degree || null,
        loginUsername: t.loginUsername || null,
        homeroomClassId: t.homeroomClassId || null,
        isActive: t.isActive !== false,
        subjects: mergedSubjects,
        subjectAssignments,
      };
    });

    if (subjectIdFilter && subjectIdFilter !== "all") {
      formattedTeachers = formattedTeachers.filter((t) =>
        t.subjectAssignments.some((sa) => sa.subjectId === subjectIdFilter)
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        teachers: formattedTeachers,
        subjects,
        rombels,
        departments,
        rombelOwnership,
        activeAcademicYear,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal memuat data penugasan mapel dan rombel guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
