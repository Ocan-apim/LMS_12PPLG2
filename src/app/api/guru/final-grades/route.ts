/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  Assignment,
  ClassModel,
  CourseClass,
  FinalGrade,
  Quiz,
  SchoolSetting,
  Submission,
  User,
} from "@/models";
import type { ISchoolSetting } from "@/models/SchoolSetting";
import { resolveSubmissionScoring, roundScore } from "@/lib/quiz-scoring";
import {
  calculateWeightedFinalGrade,
  classifyFinalGrade,
  DEFAULT_GRADING_WEIGHTS,
} from "@/lib/grading-weights";

const POLICY_B_BLOCK_MESSAGE =
  "Generate Nilai belum tersedia. Masih terdapat komponen penilaian yang belum memiliki nilai. Lengkapi penilaian terlebih dahulu.";

async function computeClassFinalGradeState(
  courseClassId: string,
  teacherId: string,
  role: string
) {
  const courseClass: any = await CourseClass.findById(courseClassId)
    .populate("subjectId", "name code")
    .populate("classRombelId", "name grade")
    .lean();

  if (!courseClass) {
    return { status: 404, message: "Kelas tidak ditemukan." };
  }

  if (role === "guru" && String(courseClass.teacherId) !== teacherId) {
    return {
      status: 403,
      message: "Akses ditolak: Anda bukan pengampu kelas ini.",
    };
  }

  // Load active Kurikulum grading weights from MongoDB
  const setting = await SchoolSetting.findOne()
    .select("gradingWeights")
    .lean<ISchoolSetting | null>();
  const quizWeight =
    typeof setting?.gradingWeights?.quizWeight === "number"
      ? setting.gradingWeights.quizWeight
      : DEFAULT_GRADING_WEIGHTS.quizWeight;
  const assignmentWeight =
    typeof setting?.gradingWeights?.assignmentWeight === "number"
      ? setting.gradingWeights.assignmentWeight
      : DEFAULT_GRADING_WEIGHTS.assignmentWeight;

  // Query ONLY published, non-archived graded activities (never Materials or ClassPost announcements)
  const [rawAssignments, rawQuizzes] = await Promise.all([
    Assignment.find({
      courseClassId,
      isArchived: { $ne: true },
      isPublished: { $ne: false },
    })
      .select("_id title type maxScore quizId")
      .lean(),
    Quiz.find({
      courseClassId,
      isPublished: true,
    })
      .select("_id title totalPoints maxRawPoints questions")
      .lean(),
  ]);

  const quizMap = new Map<string, any>();
  for (const q of rawQuizzes as any[]) {
    quizMap.set(String(q._id), q);
  }

  // Deduplicate quizzes linked via Assignment.quizId so each activity is counted once
  const linkedQuizIds = new Set<string>();
  const tugasItems: any[] = [];
  const quizItems: Array<{
    _id: string;
    assignmentId?: string;
    quizId: string;
    title: string;
    quizDoc?: any;
    assignmentDoc?: any;
  }> = [];

  for (const a of rawAssignments as any[]) {
    if (a.type === "kuis" || a.quizId) {
      const qIdStr = a.quizId ? String(a.quizId) : String(a._id);
      if (a.quizId) linkedQuizIds.add(qIdStr);
      // Only include if linked quiz is published (when quizId exists)
      if (!a.quizId || quizMap.has(qIdStr)) {
        quizItems.push({
          _id: qIdStr,
          assignmentId: String(a._id),
          quizId: qIdStr,
          title: a.title,
          quizDoc: quizMap.get(qIdStr) || null,
          assignmentDoc: a,
        });
      }
    } else {
      tugasItems.push(a);
    }
  }

  for (const q of rawQuizzes as any[]) {
    const qIdStr = String(q._id);
    if (!linkedQuizIds.has(qIdStr)) {
      quizItems.push({
        _id: qIdStr,
        quizId: qIdStr,
        title: q.title,
        quizDoc: q,
      });
    }
  }

  const allAssignmentIds = rawAssignments.map((a: any) => a._id);
  const allQuizIds = rawQuizzes.map((q: any) => q._id);

  const submissions = await Submission.find({
    $or: [
      ...(allAssignmentIds.length > 0
        ? [{ assignmentId: { $in: allAssignmentIds } }]
        : []),
      ...(allQuizIds.length > 0 ? [{ quizId: { $in: allQuizIds } }] : []),
      { courseClassId },
    ],
  }).lean();

  // Resolve enrolled students
  const studentIdSet = new Set<string>();
  for (const s of courseClass.studentIds || []) {
    if (s) studentIdSet.add(String(s));
  }
  const rombelId =
    courseClass.classRombelId?._id || courseClass.classRombelId;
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
    .sort({ name: 1 })
    .select("_id name nis nisn email")
    .lean();

  // Index submissions by (studentId, activityId)
  const subByKey = new Map<string, any>();
  for (const sub of submissions as any[]) {
    const stId = String(sub.studentId || "");
    if (!stId) continue;
    if (sub.assignmentId) {
      subByKey.set(`${stId}_${sub.assignmentId}`, sub);
    }
    if (sub.quizId) {
      subByKey.set(`${stId}_${sub.quizId}`, sub);
    }
  }

  let anyGradedQuizExists = false;
  let anyGradedAssignmentExists = false;

  const studentRows = (students as any[]).map((st) => {
    const stId = String(st._id);

    // 1. Quiz/Ujian component
    const quizScores: number[] = [];
    let missingQuizCount = 0;
    let ungradedQuizCount = 0;

    for (const qi of quizItems) {
      const sub =
        subByKey.get(`${stId}_${qi.quizId}`) ||
        (qi.assignmentId ? subByKey.get(`${stId}_${qi.assignmentId}`) : null);

      if (!sub || sub.status === "assigned" || sub.attemptStatus === "in_progress") {
        missingQuizCount += 1;
        continue;
      }

      const resolved = resolveSubmissionScoring(
        sub,
        qi.quizDoc || null,
        qi.assignmentDoc || null
      );
      if (resolved.isFinalGraded && resolved.normalizedScore !== null) {
        quizScores.push(resolved.normalizedScore);
        anyGradedQuizExists = true;
      } else {
        ungradedQuizCount += 1;
      }
    }

    // 2. Tugas component
    const assignmentScores: number[] = [];
    let missingAssignmentCount = 0;
    let ungradedAssignmentCount = 0;

    for (const ti of tugasItems) {
      const sub = subByKey.get(`${stId}_${String(ti._id)}`);
      if (!sub || sub.status === "assigned") {
        missingAssignmentCount += 1;
        continue;
      }

      const resolved = resolveSubmissionScoring(sub, null, ti);
      if (resolved.isFinalGraded && resolved.normalizedScore !== null) {
        assignmentScores.push(resolved.normalizedScore);
        anyGradedAssignmentExists = true;
      } else {
        ungradedAssignmentCount += 1;
      }
    }

    const quizAverage =
      quizScores.length > 0
        ? roundScore(
            quizScores.reduce((sum, s) => sum + s, 0) / quizScores.length
          )
        : 0;
    const assignmentAverage =
      assignmentScores.length > 0
        ? roundScore(
            assignmentScores.reduce((sum, s) => sum + s, 0) /
              assignmentScores.length
          )
        : 0;

    const finalGrade = calculateWeightedFinalGrade({
      quizAvg: quizAverage,
      assignmentAvg: assignmentAverage,
      quizWeight,
      assignmentWeight,
    });
    const classified = classifyFinalGrade(finalGrade);

    const incompleteParts: string[] = [];
    if (missingQuizCount > 0) {
      incompleteParts.push(`${missingQuizCount} kuis belum dikerjakan`);
    }
    if (ungradedQuizCount > 0) {
      incompleteParts.push(`${ungradedQuizCount} kuis menunggu penilaian`);
    }
    if (missingAssignmentCount > 0) {
      incompleteParts.push(`${missingAssignmentCount} tugas belum dikumpulkan`);
    }
    if (ungradedAssignmentCount > 0) {
      incompleteParts.push(`${ungradedAssignmentCount} tugas menunggu penilaian`);
    }

    return {
      studentId: stId,
      studentName: st.name,
      identifier: st.nis || st.nisn || "-",
      quizAverage,
      assignmentAverage,
      finalGrade,
      gradeLetter: classified.letter,
      classification: classified.label,
      gradedQuizCount: quizScores.length,
      totalQuizCount: quizItems.length,
      gradedAssignmentCount: assignmentScores.length,
      totalAssignmentCount: tugasItems.length,
      missingQuizCount,
      ungradedQuizCount,
      missingAssignmentCount,
      ungradedAssignmentCount,
      hasIncompleteSubmissions: incompleteParts.length > 0,
      incompleteNote: incompleteParts.join(", "),
    };
  });

  // Policy B: every component with weight > 0 must have at least one graded activity & score
  const quizComplete = quizWeight === 0 || (quizItems.length > 0 && anyGradedQuizExists);
  const assignmentComplete =
    assignmentWeight === 0 || (tugasItems.length > 0 && anyGradedAssignmentExists);
  const canGenerate = quizComplete && assignmentComplete;

  return {
    status: 200,
    courseClass,
    weights: { quizWeight, assignmentWeight },
    readiness: {
      quizComplete,
      assignmentComplete,
      canGenerate,
      publishedQuizCount: quizItems.length,
      publishedAssignmentCount: tugasItems.length,
      blockMessage: canGenerate ? null : POLICY_B_BLOCK_MESSAGE,
    },
    studentRows,
  };
}

export async function GET(req: NextRequest) {
  const { session, error } = await requireRole(["guru", "admin"]);
  if (error || !session) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const courseClassId = searchParams.get("courseClassId") || "";

    const teacherClasses = await CourseClass.find({
      ...(session.role === "guru" ? { teacherId: session.id } : {}),
      isActive: true,
    })
      .populate("subjectId", "name code")
      .populate("classRombelId", "name grade")
      .sort({ name: 1 })
      .lean();

    const setting = await SchoolSetting.findOne()
      .select("gradingWeights")
      .lean<ISchoolSetting | null>();
    const activeWeights = {
      quizWeight:
        typeof setting?.gradingWeights?.quizWeight === "number"
          ? setting.gradingWeights.quizWeight
          : DEFAULT_GRADING_WEIGHTS.quizWeight,
      assignmentWeight:
        typeof setting?.gradingWeights?.assignmentWeight === "number"
          ? setting.gradingWeights.assignmentWeight
          : DEFAULT_GRADING_WEIGHTS.assignmentWeight,
    };

    if (!courseClassId) {
      return NextResponse.json({
        success: true,
        data: {
          classes: teacherClasses,
          weights: activeWeights,
          readiness: null,
          savedGrades: [],
          previewRows: [],
        },
      });
    }

    if (!mongoose.Types.ObjectId.isValid(courseClassId)) {
      return NextResponse.json(
        { success: false, message: "Format ID kelas tidak valid." },
        { status: 400 }
      );
    }

    const computed = await computeClassFinalGradeState(
      courseClassId,
      session.id,
      session.role
    );
    if (computed.status !== 200) {
      return NextResponse.json(
        { success: false, message: computed.message },
        { status: computed.status }
      );
    }

    const savedGrades = await FinalGrade.find({ courseClassId })
      .populate("studentId", "name nis nisn")
      .sort({ "studentId.name": 1 })
      .lean();

    return NextResponse.json({
      success: true,
      data: {
        classes: teacherClasses,
        weights: computed.weights,
        readiness: computed.readiness,
        previewRows: computed.studentRows,
        savedGrades: (savedGrades as any[]).map((fg) => ({
          _id: String(fg._id),
          studentId: String(fg.studentId?._id || fg.studentId),
          studentName: fg.studentId?.name || "Siswa",
          identifier: fg.studentId?.nis || fg.studentId?.nisn || "-",
          quizAverage: fg.quizAverage,
          assignmentAverage: fg.assignmentAverage,
          finalGrade: fg.finalGrade,
          gradeLetter: fg.gradeLetter,
          classification: fg.classification,
          quizWeight: fg.quizWeight,
          assignmentWeight: fg.assignmentWeight,
          hasIncompleteSubmissions: Boolean(fg.hasIncompleteSubmissions),
          incompleteNote: fg.incompleteNote || "",
          generatedAt: fg.generatedAt,
        })),
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat data Generate Nilai";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireRole(["guru", "admin"]);
  if (error || !session) return error;

  try {
    const body = await req.json().catch(() => ({}));
    const courseClassId = String(body?.courseClassId || "").trim();

    if (!courseClassId || !mongoose.Types.ObjectId.isValid(courseClassId)) {
      return NextResponse.json(
        { success: false, message: "Pilih kelas yang valid terlebih dahulu." },
        { status: 400 }
      );
    }

    await connectDB();

    const computed = await computeClassFinalGradeState(
      courseClassId,
      session.id,
      session.role
    );
    if (computed.status !== 200) {
      return NextResponse.json(
        { success: false, message: computed.message },
        { status: computed.status }
      );
    }

    // Strict Policy B enforcement on backend
    if (!computed.readiness?.canGenerate) {
      return NextResponse.json(
        {
          success: false,
          message: POLICY_B_BLOCK_MESSAGE,
          data: {
            readiness: computed.readiness,
            weights: computed.weights,
          },
        },
        { status: 400 }
      );
    }

    const rows = computed.studentRows || [];
    const now = new Date();
    const { quizWeight, assignmentWeight } = computed.weights!;
    const teacherId = String(computed.courseClass.teacherId || session.id);

    if (rows.length > 0) {
      await FinalGrade.bulkWrite(
        rows.map((r) => ({
          updateOne: {
            filter: {
              courseClassId: new mongoose.Types.ObjectId(courseClassId),
              studentId: new mongoose.Types.ObjectId(r.studentId),
            },
            update: {
              $set: {
                teacherId: new mongoose.Types.ObjectId(teacherId),
                academicYear: computed.courseClass.academicYear || undefined,
                quizAverage: r.quizAverage,
                assignmentAverage: r.assignmentAverage,
                finalGrade: r.finalGrade,
                gradeLetter: r.gradeLetter,
                classification: r.classification,
                quizWeight,
                assignmentWeight,
                gradedQuizCount: r.gradedQuizCount,
                totalQuizCount: r.totalQuizCount,
                gradedAssignmentCount: r.gradedAssignmentCount,
                totalAssignmentCount: r.totalAssignmentCount,
                hasIncompleteSubmissions: r.hasIncompleteSubmissions,
                incompleteNote: r.incompleteNote || undefined,
                generatedAt: now,
                generatedBy: new mongoose.Types.ObjectId(session.id),
              },
            },
            upsert: true,
          },
        }))
      );
    }

    return NextResponse.json({
      success: true,
      message: `Berhasil generate nilai akhir untuk ${rows.length} siswa (Bobot Kuis ${quizWeight}% / Tugas ${assignmentWeight}%).`,
      data: {
        weights: computed.weights,
        readiness: computed.readiness,
        generatedAt: now,
        results: rows,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal melakukan Generate Nilai";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
