/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "crypto";
import {
  Assignment,
  CourseClass,
  Quiz,
  RaporImportBatch,
  RaporRecord,
  Subject,
  User,
} from "@/models";
import type { HomeroomClassInfo } from "@/lib/wali-kelas";
import { getActiveStudentIdsForRombel } from "@/lib/rombel-enrollment";
import { calculateRaporStudentGrade } from "@/lib/rapor-pure";
import { getRaporWeightsForPeriod } from "@/lib/rapor-weights";
import { parseRaporExcelWorkbook } from "@/lib/rapor-excel";

export interface RaporStudentPreview {
  studentId: string;
  studentName: string;
  activities: Array<{
    activityId: string;
    sourceType: "assignment" | "quiz";
    category: "tugas" | "kuis" | "ujian";
    title: string;
    score: number | null;
  }>;
  tugasAverage: number | null;
  kuisAverage: number | null;
  ujianAverage: number | null;
  finalGrade: number | null;
  gradeLetter: "A" | "B" | "C" | "D" | null;
  classification: string | null;
  complete: boolean;
  missingComponents: string[];
}

export interface RaporImportPreviewResult {
  valid: boolean;
  canConfirm: boolean;
  errors: string[];
  warnings: string[];
  duplicateStatus: "new" | "exact_duplicate" | "update_existing";
  existingBatchInfo: {
    importedAt: string;
    fileName: string;
    acceptedCount: number;
  } | null;
  fileHash: string;
  summary: {
    subjectId: string;
    subjectName: string;
    teacherId: string;
    teacherName: string;
    rombelId: string;
    rombelName: string;
    courseClassId: string;
    academicYear: string;
    semester: "Ganjil" | "Genap";
    totalStudents: number;
    totalActivities: number;
    availableGradeCount: number;
    missingGradeCount: number;
    completeStudentCount: number;
    incompleteStudentCount: number;
  } | null;
  weights: {
    tugasWeight: number;
    kuisWeight: number;
    ujianWeight: number;
    isConfigured: boolean;
    configuredAt: string | null;
  };
  studentPreviews: RaporStudentPreview[];
}

export async function validateAndPreviewRaporImport(params: {
  buffer: Buffer;
  homeroomClass: HomeroomClassInfo;
  expectedSubjectId: string;
  academicYear: string;
  semester: "Ganjil" | "Genap";
}): Promise<RaporImportPreviewResult> {
  const fileHash = crypto
    .createHash("sha256")
    .update(params.buffer)
    .digest("hex");

  const weights = await getRaporWeightsForPeriod(
    params.academicYear,
    params.semester
  );

  const parsed = parseRaporExcelWorkbook(params.buffer);
  const errors: string[] = [...parsed.errors];
  const warnings: string[] = [];

  if (!parsed.metadata || !parsed.parsedRows) {
    return {
      valid: false,
      canConfirm: false,
      errors,
      warnings,
      duplicateStatus: "new",
      existingBatchInfo: null,
      fileHash,
      summary: null,
      weights: {
        tugasWeight: weights.tugasWeight,
        kuisWeight: weights.kuisWeight,
        ujianWeight: weights.ujianWeight,
        isConfigured: weights.isConfigured,
        configuredAt: weights.configuredAt
          ? weights.configuredAt.toISOString()
          : null,
      },
      studentPreviews: [],
    };
  }

  const meta = parsed.metadata;

  // 1. Verify Rombel ownership
  if (String(meta.rombelId) !== String(params.homeroomClass.id)) {
    errors.push(
      `File Excel ini berasal dari rombel lain dan bukan untuk kelas ${params.homeroomClass.name}.`
    );
  }

  // 2. Verify Subject match
  if (String(meta.subjectId) !== String(params.expectedSubjectId)) {
    errors.push(
      "File Excel ini tidak sesuai dengan mata pelajaran yang dipilih untuk diimpor."
    );
  }

  // 3. Verify Academic Year and Semester match
  if (
    meta.academicYear !== params.academicYear ||
    meta.semester !== params.semester
  ) {
    errors.push(
      `Periode file (${meta.academicYear} - ${meta.semester}) tidak sesuai dengan periode aktif yang dipilih (${params.academicYear} - ${params.semester}).`
    );
  }

  // 4. Verify CourseClass, Subject, Teacher in DB
  const [courseClass, subjectDoc, teacherDoc] = await Promise.all([
    CourseClass.findById(meta.courseClassId)
      .select("_id name teacherId subjectId classRombelId assignedRombelIds studentIds")
      .lean<any>(),
    Subject.findById(params.expectedSubjectId)
      .select("_id name code")
      .lean<any>(),
    User.findById(meta.teacherId).select("_id name").lean<any>(),
  ]);

  if (!courseClass) {
    errors.push("Kelas Mapel pada metadata file tidak ditemukan di database.");
  } else {
    const belongsToRombel =
      String(courseClass.classRombelId || "") === String(params.homeroomClass.id) ||
      (Array.isArray(courseClass.assignedRombelIds) &&
        courseClass.assignedRombelIds.some(
          (rid: unknown) => String(rid) === String(params.homeroomClass.id)
        ));
    if (!belongsToRombel) {
      errors.push(
        `Kelas Mapel "${courseClass.name}" tidak terdaftar pada rombel ${params.homeroomClass.name}.`
      );
    }
    if (String(courseClass.subjectId || "") !== String(params.expectedSubjectId)) {
      errors.push("Mata pelajaran pada Kelas Mapel tidak sesuai dengan target impor.");
    }
  }

  // 5. Verify all activity IDs belong to this CourseClass
  if (courseClass) {
    const [dbAssignments, dbQuizzes] = await Promise.all([
      Assignment.find({
        courseClassId: courseClass._id,
        isArchived: { $ne: true },
      })
        .select("_id")
        .lean(),
      Quiz.find({ courseClassId: courseClass._id }).select("_id").lean(),
    ]);
    const validActivityIds = new Set<string>([
      ...dbAssignments.map((a: any) => String(a._id)),
      ...dbQuizzes.map((q: any) => String(q._id)),
    ]);

    for (const act of meta.activities) {
      if (!validActivityIds.has(String(act.activityId))) {
        errors.push(
          `Aktivitas "${act.title}" (${act.activityId}) tidak ditemukan atau sudah diarsipkan pada Kelas Mapel ini.`
        );
      }
    }
  }

  // 6. Verify all student IDs belong to this rombel
  const activeRombelStudentIds = await getActiveStudentIdsForRombel(
    params.homeroomClass.id
  );
  const authorizedStudentSet = new Set<string>(
    activeRombelStudentIds.map((id) => String(id))
  );
  if (Array.isArray(courseClass?.studentIds)) {
    for (const sid of courseClass.studentIds) {
      authorizedStudentSet.add(String(sid));
    }
  }

  for (const row of parsed.parsedRows) {
    if (!authorizedStudentSet.has(String(row.studentId))) {
      errors.push(
        `Siswa "${row.studentName}" (${row.studentId}) bukan anggota aktif rombel ${params.homeroomClass.name}.`
      );
    }
  }

  // 7. Compute per-student final grade previews
  let availableGradeCount = 0;
  let missingGradeCount = 0;
  let completeStudentCount = 0;
  let incompleteStudentCount = 0;

  const studentPreviews: RaporStudentPreview[] = parsed.parsedRows.map((row) => {
    for (const act of row.activityScores) {
      if (typeof act.score === "number" && Number.isFinite(act.score)) {
        availableGradeCount++;
      } else {
        missingGradeCount++;
      }
    }

    const calc = calculateRaporStudentGrade({
      activities: row.activityScores.map((a) => ({
        category: a.category,
        score: a.score,
      })),
      weights,
    });

    if (calc.complete) {
      completeStudentCount++;
    } else {
      incompleteStudentCount++;
    }

    return {
      studentId: row.studentId,
      studentName: row.studentName,
      activities: row.activityScores.map((a) => ({
        activityId: a.activityId,
        sourceType: a.sourceType,
        category: a.category,
        title: a.title,
        score: a.score,
      })),
      tugasAverage: calc.tugasAverage,
      kuisAverage: calc.kuisAverage,
      ujianAverage: calc.ujianAverage,
      finalGrade: calc.finalGrade,
      gradeLetter: calc.gradeLetter,
      classification: calc.classification,
      complete: calc.complete,
      missingComponents: calc.missingComponents,
    };
  });

  if (incompleteStudentCount > 0) {
    errors.push(
      `${incompleteStudentCount} siswa masih memiliki komponen wajib yang belum lengkap nilainya. Nilai Rapor tidak dapat difinalisasi sebelum seluruh komponen berbobot > 0% terisi lengkap.`
    );
  }

  if (!weights.isConfigured) {
    warnings.push(
      `Kurikulum belum menyimpan bobot Rapor khusus untuk ${params.academicYear} (${params.semester}). Sistem menggunakan bobot default (Tugas ${weights.tugasWeight}%, Kuis ${weights.kuisWeight}%, Ujian ${weights.ujianWeight}%).`
    );
  }

  // 8. Check duplicate / existing imports
  const [existingRecordsCount, latestBatch] = await Promise.all([
    RaporRecord.countDocuments({
      academicYear: params.academicYear,
      semester: params.semester,
      rombelId: params.homeroomClass.id,
      subjectId: params.expectedSubjectId,
    }),
    RaporImportBatch.findOne({
      academicYear: params.academicYear,
      semester: params.semester,
      rombelId: params.homeroomClass.id,
      subjectId: params.expectedSubjectId,
      status: "confirmed",
    })
      .sort({ importedAt: -1 })
      .lean<any>(),
  ]);

  let duplicateStatus: "new" | "exact_duplicate" | "update_existing" = "new";
  let existingBatchInfo: RaporImportPreviewResult["existingBatchInfo"] = null;

  if (existingRecordsCount > 0 || latestBatch) {
    if (latestBatch && latestBatch.fileHash === fileHash) {
      duplicateStatus = "exact_duplicate";
      warnings.push(
        `File Excel yang sama persis sudah pernah diimpor pada ${new Date(
          latestBatch.importedAt
        ).toLocaleString("id-ID")}. Konfirmasi ulang diperlukan jika Anda tetap ingin memperbarui data.`
      );
    } else {
      duplicateStatus = "update_existing";
      warnings.push(
        `Nilai Rapor untuk mata pelajaran ini sudah pernah diimpor sebelumnya (${existingRecordsCount} siswa). Mengonfirmasi impor ini akan memperbarui catatan Rapor yang ada.`
      );
    }
    if (latestBatch) {
      existingBatchInfo = {
        importedAt: new Date(latestBatch.importedAt).toISOString(),
        fileName: latestBatch.fileName,
        acceptedCount: latestBatch.acceptedCount,
      };
    }
  }

  return {
    valid: errors.length === 0,
    canConfirm:
      errors.length === 0 &&
      studentPreviews.length > 0 &&
      incompleteStudentCount === 0,
    errors,
    warnings,
    duplicateStatus,
    existingBatchInfo,
    fileHash,
    summary: {
      subjectId: params.expectedSubjectId,
      subjectName: subjectDoc?.name || "Mata Pelajaran",
      teacherId: String(meta.teacherId),
      teacherName: teacherDoc?.name || "Guru Pengampu",
      rombelId: params.homeroomClass.id,
      rombelName: params.homeroomClass.name,
      courseClassId: String(meta.courseClassId),
      academicYear: params.academicYear,
      semester: params.semester,
      totalStudents: studentPreviews.length,
      totalActivities: meta.activities.length,
      availableGradeCount,
      missingGradeCount,
      completeStudentCount,
      incompleteStudentCount,
    },
    weights: {
      tugasWeight: weights.tugasWeight,
      kuisWeight: weights.kuisWeight,
      ujianWeight: weights.ujianWeight,
      isConfigured: weights.isConfigured,
      configuredAt: weights.configuredAt
        ? weights.configuredAt.toISOString()
        : null,
    },
    studentPreviews,
  };
}
