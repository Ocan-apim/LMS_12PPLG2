import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { rejectForeignRombelParam, requireWaliKelas } from "@/lib/wali-kelas";
import { parseAcademicYearAndSemester } from "@/lib/rapor-pure";
import { validateAndPreviewRaporImport } from "@/lib/rapor-import-service";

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

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, message: "File Excel (.xlsx) wajib dipilih." },
        { status: 400 }
      );
    }

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".xlsx") && !lowerName.endsWith(".xls")) {
      return NextResponse.json(
        {
          success: false,
          message: "Format file tidak didukung. Harap unggah file Excel (.xlsx).",
        },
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

    return NextResponse.json({
      success: true,
      data: preview,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memproses preview Excel Rapor";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
