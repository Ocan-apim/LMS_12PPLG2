/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  Assignment,
  ClassModel,
  CourseClass,
  Quiz,
  Submission,
  User,
} from "@/models";
import { resolveSubmissionScoring } from "@/lib/quiz-scoring";
import {
  categorizeRaporActivity,
  parseAcademicYearAndSemester,
  sortActivitiesChronologically,
} from "@/lib/rapor-pure";
import { getRaporWeightsForPeriod } from "@/lib/rapor-weights";
import {
  buildRaporExcelWorkbook,
  type RaporExportActivityMeta,
  type RaporExportStudentMeta,
} from "@/lib/rapor-excel";

export async function GET(req: Request) {
  const { session, error } = await requireRole(["guru", "admin"]);
  if (error || !session) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const courseClassId = searchParams.get("courseClassId");

    if (!courseClassId) {
      return NextResponse.json(
        { success: false, message: "ID kelas wajib disertakan" },
        { status: 400 }
      );
    }

    const courseClass: any = await CourseClass.findById(courseClassId)
      .populate("classRombelId", "name grade academicYear")
      .populate("subjectId", "name code")
      .lean();

    if (!courseClass) {
      return NextResponse.json(
        { success: false, message: "Kelas tidak ditemukan" },
        { status: 404 }
      );
    }

    if (
      session.role === "guru" &&
      String(courseClass.teacherId) !== String(session.id)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Akses ditolak: Anda bukan pengampu kelas ini",
        },
        { status: 403 }
      );
    }

    const rombelId =
      courseClass.classRombelId?._id || courseClass.classRombelId || null;
    const subjectId =
      courseClass.subjectId?._id || courseClass.subjectId || null;

    const { academicYear, semester } = parseAcademicYearAndSemester(
      courseClass.academicYear || courseClass.classRombelId?.academicYear
    );

    const weights = await getRaporWeightsForPeriod(academicYear, semester);

    const [rawAssignments, rawQuizzes] = await Promise.all([
      Assignment.find({
        courseClassId,
        isArchived: { $ne: true },
        isPublished: { $ne: false },
      })
        .sort({ createdAt: 1, _id: 1 })
        .select("_id title type maxScore quizId createdAt")
        .lean(),
      Quiz.find({
        courseClassId,
        isPublished: true,
      })
        .sort({ createdAt: 1, _id: 1 })
        .select("_id title totalPoints maxRawPoints questions createdAt")
        .lean(),
    ]);

    const quizMap = new Map<string, any>();
    for (const q of rawQuizzes as any[]) {
      quizMap.set(String(q._id), q);
    }

    const linkedQuizIds = new Set<string>();
    const tugasRaw: Array<{
      activityId: string;
      sourceType: "assignment";
      category: "tugas";
      title: string;
      createdAt: Date | string;
    }> = [];
    const quizUjianRaw: Array<{
      activityId: string;
      sourceType: "assignment" | "quiz";
      category: "kuis" | "ujian";
      title: string;
      createdAt: Date | string;
      assignmentId?: string;
      quizId?: string;
    }> = [];

    for (const a of rawAssignments as any[]) {
      if (a.type === "kuis" || a.quizId) {
        const qIdStr = a.quizId ? String(a.quizId) : String(a._id);
        if (a.quizId) linkedQuizIds.add(qIdStr);
        if (!a.quizId || quizMap.has(qIdStr)) {
          const category = categorizeRaporActivity({
            sourceType: "quiz",
            assignmentType: a.type,
            title: a.title,
          });
          quizUjianRaw.push({
            activityId: qIdStr,
            sourceType: a.quizId ? "quiz" : "assignment",
            category: category === "ujian" ? "ujian" : "kuis",
            title: a.title,
            createdAt: a.createdAt,
            assignmentId: String(a._id),
            quizId: qIdStr,
          });
        }
      } else {
        tugasRaw.push({
          activityId: String(a._id),
          sourceType: "assignment",
          category: "tugas",
          title: a.title,
          createdAt: a.createdAt,
        });
      }
    }

    for (const q of rawQuizzes as any[]) {
      const qIdStr = String(q._id);
      if (!linkedQuizIds.has(qIdStr)) {
        const category = categorizeRaporActivity({
          sourceType: "quiz",
          title: q.title,
        });
        quizUjianRaw.push({
          activityId: qIdStr,
          sourceType: "quiz",
          category: category === "ujian" ? "ujian" : "kuis",
          title: q.title,
          createdAt: q.createdAt,
          quizId: qIdStr,
        });
      }
    }

    const sortedTugas = sortActivitiesChronologically(
      tugasRaw.map((t) => ({ ...t, _id: t.activityId }))
    );
    const sortedQuizUjian = sortActivitiesChronologically(
      quizUjianRaw.map((q) => ({ ...q, _id: q.activityId }))
    );

    const orderedActivities: RaporExportActivityMeta[] = [
      ...sortedTugas,
      ...sortedQuizUjian,
    ].map((act, idx) => ({
      colIndex: 2 + idx,
      activityId: act.activityId,
      sourceType: act.sourceType,
      category: act.category,
      title: act.title,
      createdAt: act.createdAt
        ? new Date(act.createdAt).toISOString()
        : new Date(0).toISOString(),
    }));

    // Resolve enrolled students
    const studentIdSet = new Set<string>();
    for (const s of courseClass.studentIds || []) {
      if (s) studentIdSet.add(String(s));
    }
    if (rombelId) {
      const rombelDoc: any = await ClassModel.findById(rombelId)
        .select("studentIds")
        .lean();
      for (const s of rombelDoc?.studentIds || []) {
        if (s) studentIdSet.add(String(s));
      }
      const usersInRombel = await User.find({
        classId: rombelId,
        role: "siswa",
        isActive: { $ne: false },
      })
        .select("_id")
        .lean();
      for (const u of usersInRombel) {
        studentIdSet.add(String(u._id));
      }
    }

    const students = await User.find({
      _id: { $in: Array.from(studentIdSet) },
      role: "siswa",
    })
      .sort({ name: 1, _id: 1 })
      .select("_id name nis nisn")
      .lean();

    const studentMeta: RaporExportStudentMeta[] = (students as any[]).map(
      (st, idx) => ({
        rowIndex: idx + 1,
        studentId: String(st._id),
        nis: st.nis || "",
        nisn: st.nisn || "",
        name: st.name,
      })
    );

    const assignmentIds = (rawAssignments as any[]).map((a) => a._id);
    const quizIds = (rawQuizzes as any[]).map((q) => q._id);

    const submissions = await Submission.find({
      $or: [
        ...(assignmentIds.length > 0
          ? [{ assignmentId: { $in: assignmentIds } }]
          : []),
        ...(quizIds.length > 0 ? [{ quizId: { $in: quizIds } }] : []),
        { courseClassId },
      ],
    }).lean();

    const assignById = new Map<string, any>();
    for (const a of rawAssignments as any[]) {
      assignById.set(String(a._id), a);
    }

    const subByStudentAndAct = new Map<string, Map<string, number | null>>();
    for (const sub of submissions as any[]) {
      const stId = String(sub.studentId || "");
      if (!stId) continue;

      const aDoc = sub.assignmentId
        ? assignById.get(String(sub.assignmentId))
        : null;
      const qIdStr = sub.quizId
        ? String(sub.quizId)
        : aDoc?.quizId
          ? String(aDoc.quizId)
          : null;
      const qDoc = qIdStr ? quizMap.get(qIdStr) : null;

      const resolved = resolveSubmissionScoring(sub, qDoc, aDoc);
      const normVal = resolved.isFinalGraded ? resolved.normalizedScore : null;

      if (!subByStudentAndAct.has(stId)) {
        subByStudentAndAct.set(stId, new Map());
      }
      const stMap = subByStudentAndAct.get(stId)!;
      if (sub.assignmentId) {
        stMap.set(String(sub.assignmentId), normVal);
      }
      if (qIdStr) {
        stMap.set(qIdStr, normVal);
      }
    }

    const { buffer } = buildRaporExcelWorkbook({
      metadata: {
        courseClassId: String(courseClass._id),
        rombelId: rombelId ? String(rombelId) : "",
        subjectId: subjectId ? String(subjectId) : "",
        teacherId: String(courseClass.teacherId),
        academicYear,
        semester,
        activities: orderedActivities,
        students: studentMeta,
      },
      studentScores: subByStudentAndAct,
      weights,
    });

    const safeClassName = String(courseClass.name || "Kelas").replace(
      /[^a-zA-Z0-9_-]+/g,
      "_"
    );
    const filename = `Rapor_Nilai_${safeClassName}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal mengekspor Excel Rapor";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
