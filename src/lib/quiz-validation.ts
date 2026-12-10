import { stripRichTextToPlain } from "@/lib/rich-text";

export interface QuizQuestionValidationInput {
  id?: string;
  type?: string;
  question?: string;
  prompt?: string;
  options?: string[];
  correctAnswer?: unknown;
}

export interface QuestionValidationError {
  question?: string;
  options?: string;
  correctAnswer?: string;
}

export interface QuizPublishValidationResult {
  valid: boolean;
  message?: string;
  titleError?: string;
  questionErrors: Record<number, QuestionValidationError>;
}

const PLACEHOLDER_PROMPT_REGEX = /^(?:soal kosong\.\.\.|soal \d+\.\.\.)$/i;

function isEffectivelyEmptyPrompt(raw: unknown): boolean {
  const plain = stripRichTextToPlain(String(raw ?? "")).trim();
  if (!plain) return true;
  return PLACEHOLDER_PROMPT_REGEX.test(plain);
}

function validateSingleCorrectAnswer(
  correctAnswer: unknown,
  optionCount: number
): string | undefined {
  if (Array.isArray(correctAnswer)) {
    if (correctAnswer.length === 0) return "Tentukan jawaban yang benar.";
    if (correctAnswer.length > 1) {
      return "Pilih tepat satu jawaban yang benar (tidak boleh lebih dari satu).";
    }
    return validateSingleCorrectAnswer(correctAnswer[0], optionCount);
  }
  if (typeof correctAnswer === "number") {
    if (
      Number.isInteger(correctAnswer) &&
      correctAnswer >= 0 &&
      correctAnswer < optionCount
    ) {
      return undefined;
    }
    return "Tentukan jawaban yang benar.";
  }
  if (typeof correctAnswer === "string") {
    const trimmed = correctAnswer.trim();
    if (!trimmed) return "Tentukan jawaban yang benar.";
    if (/^[A-Za-z]$/.test(trimmed)) {
      const idx = trimmed.toUpperCase().charCodeAt(0) - 65;
      return idx >= 0 && idx < optionCount
        ? undefined
        : "Tentukan jawaban yang benar.";
    }
    if (/^\d+$/.test(trimmed)) {
      const idx = Number(trimmed);
      return Number.isInteger(idx) && idx >= 0 && idx < optionCount
        ? undefined
        : "Tentukan jawaban yang benar.";
    }
  }
  return "Tentukan jawaban yang benar.";
}

/**
 * Strict validation applied when publishing a quiz (both client & server).
 * Drafts bypass this validation until the teacher chooses to publish.
 */
export function validateQuizForPublish(params: {
  title?: string | null;
  questions?: QuizQuestionValidationInput[] | null;
}): QuizPublishValidationResult {
  const questionErrors: Record<number, QuestionValidationError> = {};
  const cleanTitle = (params.title || "").trim();
  let titleError: string | undefined;

  if (!cleanTitle) {
    titleError = "Nama kuis wajib diisi.";
  }

  const qList = Array.isArray(params.questions) ? params.questions : [];
  if (qList.length === 0) {
    return {
      valid: false,
      titleError,
      message: titleError || "Kuis wajib memiliki minimal 1 pertanyaan.",
      questionErrors,
    };
  }

  qList.forEach((q, idx) => {
    const qErr: QuestionValidationError = {};
    const rawText = q.question ?? q.prompt ?? "";

    if (isEffectivelyEmptyPrompt(rawText)) {
      qErr.question = "Pertanyaan tidak boleh kosong.";
    }

    const qType = q.type === "essay" ? "essay" : "pilihan_ganda";
    if (qType === "pilihan_ganda") {
      const opts = Array.isArray(q.options) ? q.options : [];
      const nonEmptyCount = opts.filter((opt) => Boolean(String(opt ?? "").trim())).length;
      if (opts.length < 2 || nonEmptyCount < 2) {
        qErr.options = "Minimal harus ada 2 pilihan jawaban yang terisi.";
      } else if (opts.some((opt) => !String(opt ?? "").trim())) {
        qErr.options = "Pilihan jawaban tidak boleh kosong.";
      }

      const ansErr = validateSingleCorrectAnswer(q.correctAnswer, opts.length);
      if (ansErr) {
        qErr.correctAnswer = ansErr;
      }
    }

    if (qErr.question || qErr.options || qErr.correctAnswer) {
      questionErrors[idx] = qErr;
    }
  });

  const hasQuestionErrors = Object.keys(questionErrors).length > 0;
  if (titleError || hasQuestionErrors) {
    const firstIdx = Object.keys(questionErrors)
      .map(Number)
      .sort((a, b) => a - b)[0];
    const firstQErr = firstIdx !== undefined ? questionErrors[firstIdx] : null;
    const firstMsg =
      titleError ||
      (firstQErr
        ? `Soal #${firstIdx + 1}: ${
            firstQErr.question || firstQErr.options || firstQErr.correctAnswer
          }`
        : "Data kuis belum lengkap.");

    return {
      valid: false,
      titleError,
      message: firstMsg,
      questionErrors,
    };
  }

  return {
    valid: true,
    questionErrors: {},
  };
}
