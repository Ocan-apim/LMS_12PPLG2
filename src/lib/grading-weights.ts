export interface GradingWeightsConfig {
  quizWeight: number;
  assignmentWeight: number;
}

export const DEFAULT_GRADING_WEIGHTS: GradingWeightsConfig = {
  quizWeight: 70,
  assignmentWeight: 30,
};

export function validateGradingWeights(input: {
  quizWeight: unknown;
  assignmentWeight: unknown;
}): {
  valid: boolean;
  message?: string;
  quizWeight?: number;
  assignmentWeight?: number;
} {
  const q = Number(input.quizWeight);
  const a = Number(input.assignmentWeight);

  if (!Number.isFinite(q) || !Number.isFinite(a)) {
    return {
      valid: false,
      message: "Bobot nilai Kuis/Ujian dan Tugas harus berupa angka yang valid.",
    };
  }

  if (q < 0 || a < 0) {
    return {
      valid: false,
      message: "Persentase bobot nilai tidak boleh bernilai negatif.",
    };
  }

  if (q > 100 || a > 100) {
    return {
      valid: false,
      message: "Persentase masing-masing komponen tidak boleh melebihi 100%.",
    };
  }

  const totalHundredths = Math.round((q + a) * 100);
  if (totalHundredths !== 10000) {
    return {
      valid: false,
      message: `Total bobot nilai harus tepat 100% (saat ini: ${Math.round((q + a) * 100) / 100}%).`,
    };
  }

  return {
    valid: true,
    quizWeight: Math.round(q * 100) / 100,
    assignmentWeight: Math.round(a * 100) / 100,
  };
}

export function calculateWeightedFinalGrade(params: {
  quizAvg: number;
  assignmentAvg: number;
  quizWeight: number;
  assignmentWeight: number;
}): number {
  const raw =
    (params.quizAvg * params.quizWeight +
      params.assignmentAvg * params.assignmentWeight) /
    100;
  if (!Number.isFinite(raw)) return 0;
  const clamped = Math.max(0, Math.min(100, raw));
  return Math.round((clamped + Number.EPSILON) * 100) / 100;
}

export function classifyFinalGrade(score: number): {
  letter: "A" | "B" | "C" | "D";
  label: string;
} {
  if (score >= 85) return { letter: "A", label: "Sangat Baik" };
  if (score >= 75) return { letter: "B", label: "Baik" };
  if (score >= 60) return { letter: "C", label: "Cukup" };
  return { letter: "D", label: "Kurang" };
}
