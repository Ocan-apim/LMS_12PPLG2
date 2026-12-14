function classifyRaporGrade(score: number): {
  letter: "A" | "B" | "C" | "D";
  label: string;
} {
  if (score >= 85) return { letter: "A", label: "Sangat Baik" };
  if (score >= 75) return { letter: "B", label: "Baik" };
  if (score >= 60) return { letter: "C", label: "Cukup" };
  return { letter: "D", label: "Kurang" };
}

export type RaporActivityCategory = "tugas" | "kuis" | "ujian";

export interface RaporWeightsConfig {
  tugasWeight: number;
  kuisWeight: number;
  ujianWeight: number;
}

export const DEFAULT_RAPOR_WEIGHTS: RaporWeightsConfig = {
  tugasWeight: 40,
  kuisWeight: 20,
  ujianWeight: 40,
};

export function validateRaporWeights(input: {
  tugasWeight: unknown;
  kuisWeight: unknown;
  ujianWeight: unknown;
}): {
  valid: boolean;
  message?: string;
  weights?: RaporWeightsConfig;
} {
  const t = Number(input.tugasWeight);
  const k = Number(input.kuisWeight);
  const u = Number(input.ujianWeight);

  if (!Number.isFinite(t) || !Number.isFinite(k) || !Number.isFinite(u)) {
    return {
      valid: false,
      message: "Bobot Tugas, Kuis, dan Ujian harus berupa angka yang valid.",
    };
  }

  if (t < 0 || k < 0 || u < 0) {
    return {
      valid: false,
      message: "Persentase bobot nilai tidak boleh bernilai negatif.",
    };
  }

  if (t > 100 || k > 100 || u > 100) {
    return {
      valid: false,
      message: "Persentase masing-masing komponen tidak boleh melebihi 100%.",
    };
  }

  const totalHundredths = Math.round((t + k + u) * 100);
  if (totalHundredths !== 10000) {
    return {
      valid: false,
      message: `Total bobot Rapor harus tepat 100% (saat ini: ${
        Math.round((t + k + u) * 100) / 100
      }%).`,
    };
  }

  return {
    valid: true,
    weights: {
      tugasWeight: Math.round(t * 100) / 100,
      kuisWeight: Math.round(k * 100) / 100,
      ujianWeight: Math.round(u * 100) / 100,
    },
  };
}

export function categorizeRaporActivity(params: {
  sourceType: "assignment" | "quiz";
  assignmentType?: string;
  title?: string;
}): RaporActivityCategory {
  if (params.sourceType === "assignment" && params.assignmentType !== "kuis") {
    return "tugas";
  }
  const title = params.title || "";
  if (/\b(ujian|uts|uas|pts|pas|pat|ukk)\b/i.test(title)) {
    return "ujian";
  }
  return "kuis";
}

export function sortActivitiesChronologically<
  T extends { createdAt?: Date | string | null; _id?: unknown }
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    const safeA = Number.isFinite(timeA) ? timeA : 0;
    const safeB = Number.isFinite(timeB) ? timeB : 0;
    if (safeA !== safeB) return safeA - safeB;
    return String(a._id ?? "").localeCompare(String(b._id ?? ""));
  });
}

export function parseAcademicYearAndSemester(
  raw?: string | null,
  explicitSemester?: string | null
): { academicYear: string; semester: "Ganjil" | "Genap" } {
  const cleaned = String(raw || "").trim();
  const semester: "Ganjil" | "Genap" =
    explicitSemester === "Ganjil" || explicitSemester === "Genap"
      ? explicitSemester
      : "Genap";

  if (!cleaned) {
    return { academicYear: "2024/2025", semester };
  }

  const match = cleaned.match(/^(.+?)\s*[-–]\s*(Ganjil|Genap)$/i);
  if (match) {
    const semNormalized =
      match[2].toLowerCase() === "ganjil" ? "Ganjil" : "Genap";
    return {
      academicYear: match[1].trim(),
      semester:
        explicitSemester === "Ganjil" || explicitSemester === "Genap"
          ? explicitSemester
          : semNormalized,
    };
  }

  return { academicYear: cleaned, semester };
}

function roundTwo(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function computeComponentAverage(
  scores: Array<number | null | undefined>
): { average: number | null; hasMissing: boolean } {
  if (scores.length === 0) {
    return { average: null, hasMissing: true };
  }
  const valid: number[] = [];
  for (const s of scores) {
    if (typeof s !== "number" || !Number.isFinite(s)) {
      return { average: null, hasMissing: true };
    }
    valid.push(s);
  }
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return { average: roundTwo(sum / valid.length), hasMissing: false };
}

export function calculateRaporStudentGrade(params: {
  activities: Array<{
    category: RaporActivityCategory;
    score: number | null | undefined;
  }>;
  weights: RaporWeightsConfig;
}): {
  complete: boolean;
  finalGrade: number | null;
  gradeLetter: "A" | "B" | "C" | "D" | null;
  classification: string | null;
  tugasAverage: number | null;
  kuisAverage: number | null;
  ujianAverage: number | null;
  missingComponents: string[];
} {
  const tugasScores = params.activities
    .filter((a) => a.category === "tugas")
    .map((a) => a.score);
  const kuisScores = params.activities
    .filter((a) => a.category === "kuis")
    .map((a) => a.score);
  const ujianScores = params.activities
    .filter((a) => a.category === "ujian")
    .map((a) => a.score);

  const tugasRes = computeComponentAverage(tugasScores);
  const kuisRes = computeComponentAverage(kuisScores);
  const ujianRes = computeComponentAverage(ujianScores);

  const missingComponents: string[] = [];
  if (params.weights.tugasWeight > 0 && tugasRes.hasMissing) {
    missingComponents.push("Tugas");
  }
  if (params.weights.kuisWeight > 0 && kuisRes.hasMissing) {
    missingComponents.push("Kuis");
  }
  if (params.weights.ujianWeight > 0 && ujianRes.hasMissing) {
    missingComponents.push("Ujian");
  }

  if (missingComponents.length > 0) {
    return {
      complete: false,
      finalGrade: null,
      gradeLetter: null,
      classification: null,
      tugasAverage: tugasRes.average,
      kuisAverage: kuisRes.average,
      ujianAverage: ujianRes.average,
      missingComponents,
    };
  }

  const weighted =
    ((tugasRes.average ?? 0) * params.weights.tugasWeight +
      (kuisRes.average ?? 0) * params.weights.kuisWeight +
      (ujianRes.average ?? 0) * params.weights.ujianWeight) /
    100;

  const finalGrade = roundTwo(Math.max(0, Math.min(100, weighted)));
  const classified = classifyRaporGrade(finalGrade);

  return {
    complete: true,
    finalGrade,
    gradeLetter: classified.letter,
    classification: classified.label,
    tugasAverage: tugasRes.average,
    kuisAverage: kuisRes.average,
    ujianAverage: ujianRes.average,
    missingComponents: [],
  };
}
