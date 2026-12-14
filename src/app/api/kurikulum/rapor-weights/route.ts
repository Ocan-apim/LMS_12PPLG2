import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { AcademicYear, RaporWeightConfig } from "@/models";
import {
  parseAcademicYearAndSemester,
  validateRaporWeights,
} from "@/lib/rapor-pure";
import {
  getActiveAcademicPeriod,
  getRaporWeightsForPeriod,
} from "@/lib/rapor-weights";

export async function GET(req: NextRequest) {
  const { session, error } = await requireRole([
    "kurikulum",
    "guru",
    "admin",
    "kepsek",
  ]);
  if (error || !session) return error;

  try {
    await connectDB();

    const { searchParams } = new URL(req.url);
    const ayParam = searchParams.get("academicYear");
    const semParam = searchParams.get("semester");

    const activePeriod = await getActiveAcademicPeriod();
    const parsed = ayParam
      ? parseAcademicYearAndSemester(ayParam, semParam)
      : {
          academicYear: activePeriod.academicYear,
          semester:
            semParam === "Ganjil" || semParam === "Genap"
              ? semParam
              : activePeriod.semester,
        };

    const [weights, academicYears, allConfigs] = await Promise.all([
      getRaporWeightsForPeriod(parsed.academicYear, parsed.semester),
      AcademicYear.find({})
        .select("name semester isActive")
        .sort({ isActive: -1, name: -1 })
        .lean(),
      RaporWeightConfig.find({})
        .select("academicYear semester tugasWeight kuisWeight ujianWeight updatedAt")
        .sort({ academicYear: -1, semester: -1 })
        .lean(),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        weights,
        activePeriod,
        academicYears,
        configuredPeriods: allConfigs,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal memuat konfigurasi bobot nilai Rapor";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const { session, error } = await requireRole("kurikulum");
  if (error || !session) return error;

  try {
    const body = await req.json().catch(() => ({}));
    const rawAy = String(body?.academicYear || "").trim();
    const rawSem = String(body?.semester || "").trim();

    if (!rawAy || (rawSem !== "Ganjil" && rawSem !== "Genap")) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Tahun ajaran dan semester (Ganjil/Genap) wajib dipilih untuk konfigurasi bobot Rapor.",
        },
        { status: 400 }
      );
    }

    const validation = validateRaporWeights({
      tugasWeight: body?.tugasWeight,
      kuisWeight: body?.kuisWeight,
      ujianWeight: body?.ujianWeight,
    });

    if (!validation.valid || !validation.weights) {
      return NextResponse.json(
        {
          success: false,
          message:
            validation.message || "Konfigurasi bobot nilai Rapor tidak valid.",
        },
        { status: 400 }
      );
    }

    await connectDB();

    const parsedPeriod = parseAcademicYearAndSemester(rawAy, rawSem);

    const updated = await RaporWeightConfig.findOneAndUpdate(
      {
        academicYear: parsedPeriod.academicYear,
        semester: parsedPeriod.semester,
      },
      {
        $set: {
          tugasWeight: validation.weights.tugasWeight,
          kuisWeight: validation.weights.kuisWeight,
          ujianWeight: validation.weights.ujianWeight,
          updatedBy: session.id,
        },
      },
      { upsert: true, new: true }
    ).lean();

    return NextResponse.json({
      success: true,
      message: `Bobot Rapor untuk ${parsedPeriod.academicYear} (${parsedPeriod.semester}) berhasil disimpan. Catatan Rapor historis yang sudah difinalisasi tidak berubah.`,
      data: updated,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Gagal menyimpan konfigurasi bobot nilai Rapor";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
