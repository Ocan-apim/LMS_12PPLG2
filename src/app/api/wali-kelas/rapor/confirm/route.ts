import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { rejectForeignRombelParam, requireWaliKelas } from "@/lib/wali-kelas";
import { parseAcademicYearAndSemester } from "@/lib/rapor-pure";
import { validateAndPreviewRaporImport } from "@/lib/rapor-import-service";
import { RaporImportBatch, RaporRecord } from "@/models";

export async function POST(req: NextRequest) {
  const { session, homeroomClass, error } = await requireWaliKelas();
  if (error || !session || !homeroomClass) return error;

  const foreignErr = rejectForeignRombelParam(req, homeroomClass);
  if (foreignErr) return foreignErr;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const subjectId = String(formData.get("subjectId") || "").trim();
    const rawAy = String(formData.get("academicYear") || "").trim();
    const rawSem = String(formData.get("semester") || "").trim();
    const confirmOverwrite =
      String(formData.get("confirmOverwrite") || "false") === "true";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, message: "File Excel (.xlsx) wajib dipilih." },
        { status: 400 }
      );
    }

    if (!subjectId) {
      return NextResponse.json(
        { success: false, message: "Mata pelajaran target wajib dipilih." },
        { status: 400 }
      );
    }

    const { academicYear, semester } = parseAcademicYearAndSemester(
      rawAy,
      rawSem
    );

    await connectDB();

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const preview = await validateAndPreviewRaporImport({
      buffer,
      homeroomClass,
      expectedSubjectId: subjectId,
      academicYear,
      semester,
    });

    if (!preview.canConfirm || !preview.summary) {
      return NextResponse.json(
        {
          success: false,
          message:
            preview.errors[0] ||
            "Validasi file gagal. Perbaiki kesalahan terlebih dahulu sebelum mengonfirmasi impor.",
          errors: preview.errors,
        },
        { status: 400 }
      );
    }

    if (preview.duplicateStatus !== "new" && !confirmOverwrite) {
      return NextResponse.json(
        {
          success: false,
          code: "CONFIRM_OVERWRITE_REQUIRED",
          message:
            preview.duplicateStatus === "exact_duplicate"
              ? "File yang sama sudah pernah diimpor. Centang konfirmasi pembaruan untuk melanjutkan."
              : "Data Rapor mata pelajaran ini sudah ada. Centang konfirmasi pembaruan untuk menimpa data.",
        },
        { status: 409 }
      );
    }

    const now = new Date();
    const summary = preview.summary;

    // Mark previous confirmed batches for this subject/rombel/period as replaced
    await RaporImportBatch.updateMany(
      {
        academicYear,
        semester,
        rombelId: homeroomClass.id,
        subjectId,
        status: "confirmed",
      },
      { $set: { status: "replaced" } }
    );

    const batchDoc = await RaporImportBatch.create({
      academicYear,
      semester,
      rombelId: new mongoose.Types.ObjectId(homeroomClass.id),
      subjectId: new mongoose.Types.ObjectId(subjectId),
      courseClassId: new mongoose.Types.ObjectId(summary.courseClassId),
      teacherId: new mongoose.Types.ObjectId(summary.teacherId),
      importedBy: new mongoose.Types.ObjectId(session.id),
      fileName: file.name,
      fileHash: preview.fileHash,
      status: "confirmed",
      acceptedCount: preview.studentPreviews.length,
      rejectedCount: 0,
      totalStudents: preview.studentPreviews.length,
      weightsSnapshot: {
        tugasWeight: preview.weights.tugasWeight,
        kuisWeight: preview.weights.kuisWeight,
        ujianWeight: preview.weights.ujianWeight,
        configuredAt: preview.weights.configuredAt
          ? new Date(preview.weights.configuredAt)
          : null,
      },
      importedAt: now,
    });

    const bulkOps = preview.studentPreviews.map((st) => ({
      updateOne: {
        filter: {
          academicYear,
          semester,
          rombelId: new mongoose.Types.ObjectId(homeroomClass.id),
          subjectId: new mongoose.Types.ObjectId(subjectId),
          studentId: new mongoose.Types.ObjectId(st.studentId),
        },
        update: {
          $set: {
            courseClassId: new mongoose.Types.ObjectId(summary.courseClassId),
            teacherId: new mongoose.Types.ObjectId(summary.teacherId),
            activities: st.activities,
            tugasAverage: st.tugasAverage,
            kuisAverage: st.kuisAverage,
            ujianAverage: st.ujianAverage,
            finalGrade: st.finalGrade!,
            gradeLetter: st.gradeLetter!,
            classification: st.classification!,
            weightsSnapshot: {
              tugasWeight: preview.weights.tugasWeight,
              kuisWeight: preview.weights.kuisWeight,
              ujianWeight: preview.weights.ujianWeight,
              configuredAt: preview.weights.configuredAt
                ? new Date(preview.weights.configuredAt)
                : null,
            },
            importBatchId: batchDoc._id,
            importedBy: new mongoose.Types.ObjectId(session.id),
            importedAt: now,
          },
        },
        upsert: true,
      },
    }));

    if (bulkOps.length > 0) {
      await RaporRecord.bulkWrite(bulkOps);
    }

    return NextResponse.json({
      success: true,
      message: `Berhasil mengimpor ${preview.studentPreviews.length} nilai Rapor untuk ${summary.subjectName}.`,
      data: {
        batchId: String(batchDoc._id),
        acceptedCount: preview.studentPreviews.length,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menyimpan data Rapor";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
