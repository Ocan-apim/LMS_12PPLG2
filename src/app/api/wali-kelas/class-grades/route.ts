import { NextRequest, NextResponse } from "next/server";
import { rejectForeignRombelParam, requireWaliKelas } from "@/lib/wali-kelas";
import {
  buildWaliKelasClassGradesView,
  getWaliKelasAcademicDataset,
} from "@/lib/wali-kelas-academic";

export async function GET(req: NextRequest) {
  const { homeroomClass, error } = await requireWaliKelas();
  if (error || !homeroomClass) return error;

  const foreignParamError = rejectForeignRombelParam(req, homeroomClass);
  if (foreignParamError) return foreignParamError;

  try {
    const { searchParams } = new URL(req.url);
    const subjectIdParam = searchParams.get("subjectId");

    const dataset = await getWaliKelasAcademicDataset(homeroomClass, {
      academicYear: searchParams.get("academicYear"),
      semester: searchParams.get("semester"),
    });

    const view = buildWaliKelasClassGradesView(dataset, subjectIdParam);
    if (view.unauthorizedSubject || !view.data) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Akses ditolak: mata pelajaran tidak termasuk dalam rombel perwalian Anda.",
        },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      data: view.data,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat nilai kelas";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
