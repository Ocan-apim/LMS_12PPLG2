import { AcademicYear, RaporWeightConfig, SchoolSetting } from "@/models";
import {
  DEFAULT_RAPOR_WEIGHTS,
  parseAcademicYearAndSemester,
  type RaporWeightsConfig,
} from "./rapor-pure";

export interface ResolvedRaporWeights extends RaporWeightsConfig {
  academicYear: string;
  semester: "Ganjil" | "Genap";
  isConfigured: boolean;
  configuredAt: Date | null;
}

export async function getActiveAcademicPeriod(): Promise<{
  academicYear: string;
  semester: "Ganjil" | "Genap";
}> {
  const activeYearDoc = await AcademicYear.findOne({ isActive: true })
    .select("name semester")
    .lean<{ name?: string; semester?: "Ganjil" | "Genap" } | null>();

  if (activeYearDoc?.name) {
    return parseAcademicYearAndSemester(
      activeYearDoc.name,
      activeYearDoc.semester
    );
  }

  const setting = await SchoolSetting.findOne()
    .select("currentAcademicYear")
    .lean<{ currentAcademicYear?: string } | null>();

  return parseAcademicYearAndSemester(setting?.currentAcademicYear);
}

export async function getRaporWeightsForPeriod(
  academicYear: string,
  semester: "Ganjil" | "Genap"
): Promise<ResolvedRaporWeights> {
  const doc = await RaporWeightConfig.findOne({
    academicYear: academicYear.trim(),
    semester,
  }).lean<{
    tugasWeight: number;
    kuisWeight: number;
    ujianWeight: number;
    updatedAt?: Date;
  } | null>();

  if (doc) {
    return {
      academicYear: academicYear.trim(),
      semester,
      tugasWeight: doc.tugasWeight,
      kuisWeight: doc.kuisWeight,
      ujianWeight: doc.ujianWeight,
      isConfigured: true,
      configuredAt: doc.updatedAt || null,
    };
  }

  return {
    academicYear: academicYear.trim(),
    semester,
    ...DEFAULT_RAPOR_WEIGHTS,
    isConfigured: false,
    configuredAt: null,
  };
}
