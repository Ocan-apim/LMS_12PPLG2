"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { uploadMediaFile } from "@/lib/media-upload";
import {
  Clock,
  Calendar,
  Award,
  BookOpen,
  Plus,
  Trash2,
  Check,
  Image as ImageIcon,
  ChevronDown,
  Download,
  Upload,
  FileText,
  CheckCircle2,
  X,
  Loader2,
  HelpCircle,
} from "lucide-react";
import { QuizRichTextEditor } from "@/components/quiz/QuizRichTextEditor";
import { stripRichTextToPlain } from "@/lib/rich-text";
import {
  validateQuizForPublish,
  type QuestionValidationError,
} from "@/lib/quiz-validation";

const MAX_QUIZ_MINUTES = 300;
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

const BADGE_COLORS = [
  "bg-red-500",
  "bg-blue-600",
  "bg-amber-500",
  "bg-green-600",
  "bg-purple-600",
  "bg-pink-600",
];
const OPTION_KEYS = ["A", "B", "C", "D", "E", "F"];

interface QuizOption {
  key: string;
  badgeColor: string;
  text: string;
}

interface QuestionItem {
  id: string;
  type: "pilihan_ganda" | "essay";
  prompt: string;
  options: QuizOption[];
  correctAnswer: string;
  points: number;
  pointsFalse?: number;
  imageUrl?: string;
}

interface TeacherClass {
  _id: string;
  name: string;
}

interface GuruQuizBuilderProps {
  editQuizId?: string;
}

function secondsToMinutesValue(seconds: unknown): number {
  const secs = Number(seconds);
  if (!Number.isFinite(secs) || secs <= 0) return 10;
  const mins = Math.round((secs / 60) * 100) / 100;
  return mins > 0 ? mins : 1;
}

export function GuruQuizBuilder({ editQuizId }: GuruQuizBuilderProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialClassId = searchParams.get("classId") || "";
  const isEditMode = Boolean(editQuizId);

  const [classes, setClasses] = useState<TeacherClass[]>([]);
  const [selectedClassId, setSelectedClassId] = useState(initialClassId);
  const [quizTitle, setQuizTitle] = useState("");
  const [durationMinutesInput, setDurationMinutesInput] = useState<string>("10");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("23:59");
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [loadingExisting, setLoadingExisting] = useState(isEditMode);

  // Dropdown states for top bar
  const [pointsDropdownOpen, setPointsDropdownOpen] = useState(false);
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);

  // Initial questions list
  const [questions, setQuestions] = useState<QuestionItem[]>([
    {
      id: "q-1",
      type: "pilihan_ganda",
      prompt: "Berapakah hasil dari 5 + 7 = ?",
      options: [
        { key: "A", badgeColor: "bg-red-500", text: "" },
        { key: "B", badgeColor: "bg-blue-600", text: "" },
        { key: "C", badgeColor: "bg-amber-500", text: "19" },
        { key: "D", badgeColor: "bg-green-600", text: "" },
      ],
      correctAnswer: "C",
      points: 10,
    },
    {
      id: "q-2",
      type: "pilihan_ganda",
      prompt: "Siapakah penemu bola lampu?",
      options: [
        { key: "A", badgeColor: "bg-red-500", text: "Thomas Alva Edison" },
        { key: "B", badgeColor: "bg-blue-600", text: "Nikola Tesla" },
        { key: "C", badgeColor: "bg-amber-500", text: "Alexander Graham Bell" },
        { key: "D", badgeColor: "bg-green-600", text: "Albert Einstein" },
      ],
      correctAnswer: "A",
      points: 10,
    },
    {
      id: "q-3",
      type: "essay",
      prompt: "",
      options: [],
      correctAnswer: "",
      points: 10,
    },
  ]);

  const [publishing, setPublishing] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [deletingDraft, setDeletingDraft] = useState(false);
  const [isPublished, setIsPublished] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [error, setError] = useState("");
  const [titleError, setTitleError] = useState<string | undefined>(undefined);
  const [questionErrors, setQuestionErrors] = useState<
    Record<number, QuestionValidationError>
  >({});
  const [isImporting, setIsImporting] = useState(false);
  const [importSuccessMessage, setImportSuccessMessage] = useState<string | null>(null);
  const [showFormatGuide, setShowFormatGuide] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Track newly uploaded images in this session for clean removal if discarded before save
  const sessionUploadedUrlsRef = useRef<Set<string>>(new Set());

  // Load Teacher Classes
  useEffect(() => {
    async function loadClasses() {
      try {
        const res = await fetch("/api/guru/classes");
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setClasses(json.data);
          if (!isEditMode && !selectedClassId && json.data.length > 0) {
            setSelectedClassId(json.data[0]._id);
          }
        }
      } catch (err) {
        console.error("Gagal memuat kelas:", err);
      }
    }
    loadClasses();
  }, [isEditMode, selectedClassId]);

  // Load Existing Quiz when editing
  useEffect(() => {
    if (!editQuizId) return;
    let active = true;
    (async () => {
      try {
        setLoadingExisting(true);
        const res = await fetch(`/api/guru/quizzes/${editQuizId}`);
        const json = await res.json();
        if (!active) return;

        if (!res.ok || !json.success || !json.data) {
          setError(json.message || "Gagal memuat data kuis untuk diedit.");
          return;
        }

        const qz = json.data;
        setQuizTitle(qz.title || "");
        setIsPublished(qz.isPublished !== false);
        const clsId =
          typeof qz.courseClassId === "object" && qz.courseClassId?._id
            ? String(qz.courseClassId._id)
            : String(qz.courseClassId || "");
        if (clsId) setSelectedClassId(clsId);
        setDurationMinutesInput(String(secondsToMinutesValue(qz.durationSeconds)));
        if (qz.dueDate) {
          const d = new Date(qz.dueDate);
          if (!Number.isNaN(d.getTime())) {
            const yyyy = d.getFullYear();
            const mm = String(d.getMonth() + 1).padStart(2, "0");
            const dd = String(d.getDate()).padStart(2, "0");
            const hh = String(d.getHours()).padStart(2, "0");
            const min = String(d.getMinutes()).padStart(2, "0");
            setDueDate(`${yyyy}-${mm}-${dd}`);
            setDueTime(`${hh}:${min}`);
          }
        } else {
          setDueDate("");
          setDueTime("23:59");
        }

        if (Array.isArray(qz.questions) && qz.questions.length > 0) {
          const mapped: QuestionItem[] = qz.questions.map(
            (item: Record<string, unknown>, idx: number) => {
              const qType = item.type === "essay" ? "essay" : "pilihan_ganda";
              const rawOpts = Array.isArray(item.options) ? item.options : [];
              const opts: QuizOption[] =
                qType === "pilihan_ganda"
                  ? (rawOpts.length > 0 ? rawOpts : ["", "", "", ""]).map((t, oIdx) => ({
                      key: OPTION_KEYS[oIdx] || String(oIdx + 1),
                      badgeColor: BADGE_COLORS[oIdx % BADGE_COLORS.length],
                      text: String(t || ""),
                    }))
                  : [];

              let correctKey = "A";
              if (qType === "pilihan_ganda") {
                if (typeof item.correctAnswer === "number") {
                  correctKey = OPTION_KEYS[item.correctAnswer] || "A";
                } else if (typeof item.correctAnswer === "string") {
                  const trimmed = item.correctAnswer.trim().toUpperCase();
                  if (OPTION_KEYS.includes(trimmed)) {
                    correctKey = trimmed;
                  } else if (/^\d+$/.test(trimmed)) {
                    correctKey = OPTION_KEYS[Number(trimmed)] || "A";
                  }
                }
              } else {
                correctKey = "";
              }

              return {
                id: String(item.id || `q-${idx + 1}`),
                type: qType,
                prompt: String(item.question || ""),
                options: opts,
                correctAnswer: correctKey,
                points: Number.isFinite(Number(item.points)) ? Number(item.points) : 10,
                pointsFalse: Number.isFinite(Number(item.pointsFalse))
                  ? Number(item.pointsFalse)
                  : 0,
                imageUrl:
                  typeof item.imageUrl === "string" && item.imageUrl.trim()
                    ? item.imageUrl.trim()
                    : undefined,
              };
            }
          );
          setQuestions(mapped);
          setActiveQuestionIndex(0);
        }
      } catch {
        if (active) setError("Terjadi kesalahan saat memuat kuis.");
      } finally {
        if (active) setLoadingExisting(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [editQuizId]);

  const activeQuestion = questions[activeQuestionIndex] || questions[0];

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    setError("");
    setImportSuccessMessage(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/guru/quizzes/import-word", {
        method: "POST",
        body: formData,
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Gagal mengimpor file Word");
        return;
      }

      if (Array.isArray(json.data?.questions) && json.data.questions.length > 0) {
        setQuestions(json.data.questions);
        setActiveQuestionIndex(0);

        if (!quizTitle.trim()) {
          const rawName = file.name.replace(/\.[^/.]+$/, "");
          setQuizTitle(`Kuis CBT: ${rawName}`);
        }

        setImportSuccessMessage(
          `Berhasil mengimpor ${json.data.totalQuestions} soal (${json.data.totalPoints} total poin).`
        );
      }
    } catch (err: unknown) {
      console.error("Gagal import:", err);
      setError("Terjadi kesalahan saat memproses file");
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function handleAddQuestion() {
    const newQ: QuestionItem = {
      id: `q-${Date.now()}`,
      type: "pilihan_ganda",
      prompt: "",
      options: [
        { key: "A", badgeColor: "bg-red-500", text: "" },
        { key: "B", badgeColor: "bg-blue-600", text: "" },
        { key: "C", badgeColor: "bg-amber-500", text: "" },
        { key: "D", badgeColor: "bg-green-600", text: "" },
      ],
      correctAnswer: "",
      points: 10,
    };
    setQuestions([...questions, newQ]);
    setActiveQuestionIndex(questions.length);
  }

  async function cleanupUnreferencedSessionImage(
    urlToCheck: string | undefined,
    remainingQuestions: QuestionItem[]
  ) {
    if (!urlToCheck) return;
    // Never delete if another question in this builder still references the same image
    const stillUsedLocally = remainingQuestions.some((q) => q.imageUrl === urlToCheck);
    if (stillUsedLocally) return;

    // Only immediately delete images uploaded during this unsaved session;
    // saved quiz images are cleaned up safely by the backend on quiz PUT.
    if (sessionUploadedUrlsRef.current.has(urlToCheck)) {
      sessionUploadedUrlsRef.current.delete(urlToCheck);
      try {
        await fetch("/api/guru/quizzes/upload-image", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: urlToCheck }),
        });
      } catch {
        // best-effort cleanup
      }
    }
  }

  function handleDeleteQuestion(idx: number, e: React.MouseEvent) {
    e.stopPropagation();
    if (questions.length <= 1) {
      alert("Kuis minimal harus memiliki 1 soal!");
      return;
    }
    const targetImg = questions[idx]?.imageUrl;
    const updated = questions.filter((_, i) => i !== idx);
    setQuestions(updated);
    if (activeQuestionIndex >= updated.length) {
      setActiveQuestionIndex(updated.length - 1);
    }
    if (targetImg) {
      void cleanupUnreferencedSessionImage(targetImg, updated);
    }
  }

  function updateActiveQuestion(fields: Partial<QuestionItem>) {
    setQuestions((prev) =>
      prev.map((q, idx) =>
        idx === activeQuestionIndex ? { ...q, ...fields } : q
      )
    );
  }

  async function handleUploadQuestionImage(file: File) {
    setError("");
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError("Format gambar harus berupa PNG, JPG/JPEG, atau WebP.");
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setError("Ukuran gambar melebihi batas maksimum 5 MB.");
      return;
    }

    setUploadingImage(true);
    try {
      const uploaded = await uploadMediaFile({
        file,
        category: "quiz-images",
        courseClassId: selectedClassId || undefined,
        quizId: editQuizId || undefined,
      });

      const previousUrl = activeQuestion.imageUrl;
      const newUrl = uploaded.url;
      sessionUploadedUrlsRef.current.add(newUrl);

      const updatedQuestions = questions.map((q, idx) =>
        idx === activeQuestionIndex ? { ...q, imageUrl: newUrl } : q
      );
      setQuestions(updatedQuestions);

      if (previousUrl && previousUrl !== newUrl) {
        void cleanupUnreferencedSessionImage(previousUrl, updatedQuestions);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Terjadi kesalahan saat mengunggah gambar soal."
      );
    } finally {
      setUploadingImage(false);
    }
  }

  function handleRemoveQuestionImage() {
    const oldUrl = activeQuestion.imageUrl;
    const updatedQuestions = questions.map((q, idx) =>
      idx === activeQuestionIndex ? { ...q, imageUrl: undefined } : q
    );
    setQuestions(updatedQuestions);
    if (oldUrl) {
      void cleanupUnreferencedSessionImage(oldUrl, updatedQuestions);
    }
  }

  function handleOptionTextChange(optKey: string, newText: string) {
    const updatedOptions = activeQuestion.options.map((opt) =>
      opt.key === optKey ? { ...opt, text: newText } : opt
    );
    updateActiveQuestion({ options: updatedOptions });
  }

  function handleSetCorrectAnswer(optKey: string) {
    updateActiveQuestion({ correctAnswer: optKey });
  }

  function handleAddOption() {
    const currentCount = activeQuestion.options.length;
    if (currentCount >= 6) return;
    const nextKey = OPTION_KEYS[currentCount];
    const nextColor = BADGE_COLORS[currentCount % BADGE_COLORS.length];

    const newOptions: QuizOption[] = [
      ...activeQuestion.options,
      { key: nextKey, badgeColor: nextColor, text: "" },
    ];
    updateActiveQuestion({ options: newOptions });
  }

  function handleDeleteOption(optKey: string) {
    if (activeQuestion.options.length <= 2) {
      alert("Pilihan ganda minimal harus memiliki 2 opsi.");
      return;
    }
    const filtered = activeQuestion.options.filter((o) => o.key !== optKey);
    const rekeyed: QuizOption[] = filtered.map((o, i) => ({
      key: OPTION_KEYS[i],
      badgeColor: BADGE_COLORS[i],
      text: o.text,
    }));
    const newCorrect = rekeyed.some((o) => o.key === activeQuestion.correctAnswer)
      ? activeQuestion.correctAnswer
      : rekeyed[0].key;
    updateActiveQuestion({ options: rekeyed, correctAnswer: newCorrect });
  }

  async function handleSaveQuiz(publish: boolean) {
    setError("");
    setTitleError(undefined);
    setQuestionErrors({});

    if (!selectedClassId) {
      setError("Pilih kelas tujuan terlebih dahulu");
      return;
    }

    const parsedMinutes = Number(durationMinutesInput);
    if (!Number.isFinite(parsedMinutes) || parsedMinutes <= 0) {
      setError("Waktu (menit) harus berupa angka positif yang valid (minimal 1 menit).");
      return;
    }
    if (parsedMinutes > MAX_QUIZ_MINUTES) {
      setError(`Waktu (menit) tidak boleh melebihi ${MAX_QUIZ_MINUTES} menit.`);
      return;
    }

    const letterMap: Record<string, number> = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5 };
    const durationSeconds = Math.round(parsedMinutes * 60);
    const totalPoints = questions.reduce((acc, q) => acc + (q.points || 10), 0);

    const formattedQuestions = questions.map((q, idx) => {
      const correctIdx =
        q.correctAnswer && letterMap[q.correctAnswer] !== undefined
          ? letterMap[q.correctAnswer]
          : "";
      return {
        id: q.id || `q-${idx + 1}-${Date.now()}`,
        question: (q.prompt || "").trim(),
        type: q.type || "pilihan_ganda",
        imageUrl: q.imageUrl || undefined,
        options:
          q.type === "pilihan_ganda"
            ? q.options.map((o) => (o.text || "").trim())
            : [],
        correctAnswer: q.type === "pilihan_ganda" ? correctIdx : "",
        points: Number.isFinite(Number(q.points)) ? Number(q.points) : 10,
        pointsFalse: Number.isFinite(Number(q.pointsFalse))
          ? Number(q.pointsFalse)
          : 0,
      };
    });

    if (publish) {
      const validation = validateQuizForPublish({
        title: quizTitle,
        questions: formattedQuestions,
      });
      if (!validation.valid) {
        setTitleError(validation.titleError);
        setQuestionErrors(validation.questionErrors);
        setError(validation.message || "Data kuis belum lengkap.");
        const firstBadIdx = Object.keys(validation.questionErrors)
          .map(Number)
          .sort((a, b) => a - b)[0];
        if (firstBadIdx !== undefined) {
          setActiveQuestionIndex(firstBadIdx);
        }
        return;
      }
    }

    if (publish) setPublishing(true);
    else setSavingDraft(true);

    try {
      const endpoint = isEditMode
        ? `/api/guru/quizzes/${editQuizId}`
        : "/api/guru/quizzes";
      const method = isEditMode ? "PUT" : "POST";

      const combinedDueDate = dueDate
        ? new Date(`${dueDate}T${dueTime || "23:59"}:00`)
        : null;
      if (combinedDueDate && Number.isNaN(combinedDueDate.getTime())) {
        setError("Format batas waktu (deadline) kuis tidak valid.");
        return;
      }

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: quizTitle.trim(),
          courseClassId: selectedClassId,
          durationMinutes: parsedMinutes,
          durationSeconds,
          totalPoints,
          dueDate: combinedDueDate ? combinedDueDate.toISOString() : null,
          questions: formattedQuestions,
          isPublished: publish,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Gagal menyimpan kuis");
        if (json.questionErrors) {
          setQuestionErrors(json.questionErrors);
        }
      } else {
        sessionUploadedUrlsRef.current.clear();
        setIsPublished(publish);
        if (publish && isEditMode) {
          router.push(`/guru/assignments/${editQuizId}`);
        } else {
          router.push(`/guru/classes/${selectedClassId}`);
        }
        router.refresh();
      }
    } catch {
      setError("Terjadi kesalahan sistem");
    } finally {
      setPublishing(false);
      setSavingDraft(false);
    }
  }

  async function handleDeleteDraft() {
    if (!isEditMode || !editQuizId || isPublished) return;
    if (!confirm("Hapus draf kuis ini secara permanen?")) return;
    setDeletingDraft(true);
    setError("");
    try {
      const res = await fetch(`/api/guru/quizzes/${editQuizId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Gagal menghapus draf kuis");
      } else {
        router.push(`/guru/classes/${selectedClassId}`);
        router.refresh();
      }
    } catch {
      setError("Terjadi kesalahan saat menghapus draf kuis");
    } finally {
      setDeletingDraft(false);
    }
  }

  if (loadingExisting) {
    return (
      <div className="flex min-h-[300px] flex-col items-center justify-center gap-3">
        <Loader2 className="size-8 animate-spin text-blue-600" />
        <p className="text-xs font-semibold text-slate-500">Memuat data kuis...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20 max-w-7xl mx-auto">
      {/* Format Soal CBT Card */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-gradient-to-r from-blue-50/80 via-slate-50 to-indigo-50/60 border border-blue-200/70 rounded-2xl shadow-xs">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-blue-600 text-white rounded-xl shadow-xs shrink-0 mt-0.5 sm:mt-0">
            <FileText className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold text-slate-800">
                Format Soal CBT (Microsoft Word)
              </h3>
              <button
                type="button"
                onClick={() => setShowFormatGuide(true)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-800 underline transition cursor-pointer"
              >
                <HelpCircle className="size-3" />
                <span>Petunjuk Format</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
              Unduh template Word, ubah soal &amp; kunci jawaban, lalu upload kembali untuk membuat kuis secara otomatis tanpa input satu per satu.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <a
            href="/api/guru/quizzes/template"
            download="Template_Soal_CBT.docx"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition"
          >
            <Download className="size-3.5 text-blue-600" />
            <span>Download Format (.docx)</span>
          </a>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isImporting}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white shadow-xs transition disabled:opacity-60 cursor-pointer"
          >
            {isImporting ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <span>Mengimpor...</span>
              </>
            ) : (
              <>
                <Upload className="size-3.5" />
                <span>Upload Word (.docx)</span>
              </>
            )}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.doc,.txt"
            className="hidden"
            onChange={handleFileUpload}
          />
        </div>
      </div>

      {importSuccessMessage && (
        <div className="flex items-center justify-between gap-2 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
            <span>{importSuccessMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportSuccessMessage(null)}
            className="text-emerald-600 hover:text-emerald-800 p-1"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Top Header Row */}
      <div className="space-y-3">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-bold text-slate-700">
              {isEditMode ? "Edit Judul Kuis" : "Judul Kuis"}
            </label>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                isPublished
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-amber-50 text-amber-700 border-amber-200"
              }`}
            >
              {isPublished ? "Status: Terbit" : "Status: Draf"}
            </span>
          </div>
          <input
            type="text"
            placeholder="Masukkan judul kuis di sini..."
            value={quizTitle}
            onChange={(e) => {
              setQuizTitle(e.target.value);
              if (titleError) setTitleError(undefined);
            }}
            className={`w-full rounded-xl border bg-white px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none transition shadow-xs ${
              titleError
                ? "border-rose-400 focus:border-rose-500"
                : "border-slate-200 focus:border-blue-500"
            }`}
          />
          {titleError && (
            <p className="mt-1 text-[11px] font-semibold text-rose-600">
              {titleError}
            </p>
          )}
        </div>

        {/* Batas Waktu (Deadline) — mengikuti pola Tenggat Waktu Tugas */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <Calendar className="size-4 text-blue-600" />
              <span>Batas Waktu (Deadline)</span>
              <span className="text-[11px] font-normal text-slate-400">
                (Opsional • Terpisah dari durasi pengerjaan kuis)
              </span>
            </div>
            {dueDate && (
              <button
                type="button"
                onClick={() => {
                  setDueDate("");
                  setDueTime("23:59");
                }}
                className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 transition cursor-pointer"
              >
                Hapus batas waktu
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="quiz-due-date"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Tanggal Berakhir
              </label>
              <input
                id="quiz-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="quiz-due-time"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Waktu Berakhir
              </label>
              <input
                id="quiz-due-time"
                type="time"
                value={dueTime}
                disabled={!dueDate}
                onChange={(e) => setDueTime(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
              />
            </div>
          </div>
        </div>

        {/* Toolbar row with Numeric Minutes Input, Points, Type Dropdown, and Publikasi Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {/* Numeric Duration Input in MINUTES */}
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500/20">
              <Clock className="size-3.5 text-slate-400 shrink-0" />
              <label
                htmlFor="quiz-duration-minutes"
                className="text-slate-600 whitespace-nowrap"
              >
                Waktu (menit):
              </label>
              <input
                id="quiz-duration-minutes"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_QUIZ_MINUTES}
                step={1}
                value={durationMinutesInput}
                onChange={(e) => setDurationMinutesInput(e.target.value)}
                placeholder="10"
                className="w-16 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-center text-xs font-bold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
              <span className="text-[11px] text-slate-500">menit</span>
            </div>

            {/* Points Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setPointsDropdownOpen(!pointsDropdownOpen);
                  setTypeDropdownOpen(false);
                }}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition cursor-pointer"
              >
                <Award className="size-3.5 text-slate-400" />
                <span>{activeQuestion.points || 10} Poin</span>
                <ChevronDown className="size-3 text-slate-400" />
              </button>

              {pointsDropdownOpen && (
                <div className="absolute left-0 top-full mt-1 w-28 rounded-xl border border-slate-200 bg-white p-1 shadow-lg z-30 text-xs">
                  {[5, 10, 15, 20, 25, 50, 100].map((pt) => (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => {
                        updateActiveQuestion({ points: pt });
                        setPointsDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-50 ${
                        activeQuestion.points === pt
                          ? "font-bold text-blue-600 bg-blue-50/50"
                          : "text-slate-700"
                      }`}
                    >
                      {pt} Poin
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Question Type Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setTypeDropdownOpen(!typeDropdownOpen);
                  setPointsDropdownOpen(false);
                }}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition cursor-pointer"
              >
                <BookOpen className="size-3.5 text-slate-400" />
                <span>
                  {activeQuestion.type === "pilihan_ganda"
                    ? "Pilihan Ganda"
                    : "Essay"}
                </span>
                <ChevronDown className="size-3 text-slate-400" />
              </button>

              {typeDropdownOpen && (
                <div className="absolute left-0 top-full mt-1 w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-lg z-30 text-xs space-y-0.5 animate-in fade-in slide-in-from-top-1">
                  <button
                    type="button"
                    onClick={() => {
                      updateActiveQuestion({
                        type: "pilihan_ganda",
                        options:
                          activeQuestion.options.length > 0
                            ? activeQuestion.options
                            : [
                                { key: "A", badgeColor: "bg-red-500", text: "" },
                                { key: "B", badgeColor: "bg-blue-600", text: "" },
                                { key: "C", badgeColor: "bg-amber-500", text: "" },
                                { key: "D", badgeColor: "bg-green-600", text: "" },
                              ],
                      });
                      setTypeDropdownOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-slate-50 ${
                      activeQuestion.type === "pilihan_ganda"
                        ? "font-bold text-blue-600 bg-blue-50/50"
                        : "text-slate-700"
                    }`}
                  >
                    <span>Jawaban Ganda</span>
                    <ChevronDown className="size-3 text-slate-400" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      updateActiveQuestion({ type: "essay" });
                      setTypeDropdownOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-slate-50 ${
                      activeQuestion.type === "essay"
                        ? "font-bold text-blue-600 bg-blue-50/50"
                        : "text-slate-700"
                    }`}
                  >
                    <span>Essay</span>
                    <ChevronDown className="size-3 text-slate-400" />
                  </button>
                </div>
              )}
            </div>

            {/* Target Class Selector (only in Create mode when teacher has multiple classes) */}
            {!isEditMode && classes.length > 1 && (
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:outline-none"
              >
                {classes.map((c) => (
                  <option key={c._id} value={c._id}>
                    Kelas: {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Draft & Publish Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {isEditMode && !isPublished && (
              <button
                type="button"
                onClick={handleDeleteDraft}
                disabled={deletingDraft || savingDraft || publishing}
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition disabled:opacity-50 cursor-pointer"
              >
                {deletingDraft ? "Menghapus..." : "Hapus Draf"}
              </button>
            )}

            {(!isEditMode || !isPublished) && (
              <button
                type="button"
                onClick={() => handleSaveQuiz(false)}
                disabled={savingDraft || publishing || uploadingImage}
                className="rounded-xl border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition disabled:opacity-50 cursor-pointer"
              >
                {savingDraft ? "Menyimpan Draf..." : "Simpan Draf"}
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSaveQuiz(true)}
              disabled={publishing || savingDraft || uploadingImage}
              className="rounded-xl bg-blue-600 px-6 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition disabled:opacity-50 cursor-pointer"
            >
              {publishing
                ? isEditMode
                  ? "Menyimpan..."
                  : "Mempublikasikan..."
                : isEditMode && isPublished
                  ? "Simpan Perubahan"
                  : isEditMode && !isPublished
                    ? "Publikasikan Draf"
                    : "Publikasi"}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Main Grid: Left Column (Daftar Soal), Right Column (Editor Soal) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Daftar Soal */}
        <div className="lg:col-span-3 space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-slate-800">Daftar Soal</span>
            <span className="text-[11px] text-slate-400">
              {questions.length} Soal
            </span>
          </div>

          {/* Questions List */}
          <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
            {questions.map((q, idx) => {
              const isActive = idx === activeQuestionIndex;
              const hasQErr = Boolean(questionErrors[idx]);
              const previewText = stripRichTextToPlain(q.prompt) || "Soal kosong...";
              return (
                <div
                  key={q.id}
                  onClick={() => setActiveQuestionIndex(idx)}
                  className={`relative cursor-pointer rounded-2xl p-3.5 transition-all border ${
                    hasQErr
                      ? "border-rose-400 bg-rose-50/70 text-rose-950 shadow-xs"
                      : isActive
                      ? "border-blue-500 bg-blue-100/90 text-blue-950 shadow-xs"
                      : "border-slate-200 bg-white hover:border-slate-300 text-slate-800 shadow-xs"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold">Soal {idx + 1}</span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteQuestion(idx, e)}
                      className="text-slate-400 hover:text-red-500 p-0.5 transition cursor-pointer"
                      title="Hapus Soal"
                      aria-label={`Hapus Soal ${idx + 1}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>

                  <p className="text-xs line-clamp-2 leading-relaxed opacity-90">
                    {previewText}
                  </p>

                  {/* Status indicator & optional image icon */}
                  <div className="mt-2 flex items-center justify-between">
                    <div className="size-2 rounded-full bg-green-500" />
                    {q.imageUrl && (
                      <span
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600"
                        title="Soal memiliki gambar"
                      >
                        <ImageIcon className="size-3" />
                        <span>Gambar</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

            {/* + Tambah Soal Button */}
            <button
              type="button"
              onClick={handleAddQuestion}
              className="w-full flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-blue-600 shadow-xs hover:bg-slate-50 transition cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>Tambah Soal</span>
            </button>
          </div>
        </div>

        {/* Right Column: Question Content Editor */}
        <div className="lg:col-span-9 space-y-4">
          {questionErrors[activeQuestionIndex] && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 space-y-0.5">
              {questionErrors[activeQuestionIndex].question && (
                <p>• {questionErrors[activeQuestionIndex].question}</p>
              )}
              {questionErrors[activeQuestionIndex].options && (
                <p>• {questionErrors[activeQuestionIndex].options}</p>
              )}
              {questionErrors[activeQuestionIndex].correctAnswer && (
                <p>• {questionErrors[activeQuestionIndex].correctAnswer}</p>
              )}
            </div>
          )}

          {/* Rich-Text Question Editor with Functional B, I, U & Tambah Gambar */}
          <QuizRichTextEditor
            questionKey={activeQuestion.id}
            value={activeQuestion.prompt}
            onChange={(html) => updateActiveQuestion({ prompt: html })}
            imageUrl={activeQuestion.imageUrl}
            uploadingImage={uploadingImage}
            onSelectImageFile={handleUploadQuestionImage}
            onRemoveImage={handleRemoveQuestionImage}
            placeholder="Ketik pertanyaan Anda di sini..."
          />

          {/* Conditional Options: Only shown if "Pilihan Ganda" */}
          {activeQuestion.type === "pilihan_ganda" && (
            <div className="space-y-3">
              {activeQuestion.options.map((opt) => {
                const isCorrect = activeQuestion.correctAnswer === opt.key;
                return (
                  <div
                    key={opt.key}
                    className={`flex items-center gap-3 rounded-2xl bg-white p-3 shadow-xs transition-all border ${
                      isCorrect
                        ? "border-green-600 ring-1 ring-green-600/30"
                        : "border-slate-200"
                    }`}
                  >
                    <div
                      className={`flex size-7 shrink-0 items-center justify-center rounded-lg text-white font-bold text-xs ${opt.badgeColor}`}
                    >
                      {opt.key}
                    </div>

                    <input
                      type="text"
                      placeholder="Tambahkan opsi jawaban..."
                      value={opt.text}
                      onChange={(e) =>
                        handleOptionTextChange(opt.key, e.target.value)
                      }
                      className="flex-1 bg-transparent text-xs text-slate-800 placeholder-slate-400 focus:outline-none"
                    />

                    {activeQuestion.options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteOption(opt.key)}
                        className="p-1 text-slate-300 hover:text-red-500 transition cursor-pointer"
                        title="Hapus Opsi"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleSetCorrectAnswer(opt.key)}
                      className={`flex size-6 shrink-0 items-center justify-center rounded-full border transition cursor-pointer ${
                        isCorrect
                          ? "border-green-600 bg-green-600 text-white"
                          : "border-slate-300 text-transparent hover:border-green-500"
                      }`}
                      title={isCorrect ? "Jawaban Benar" : "Tandai Jawaban Benar"}
                    >
                      <Check className="size-3.5 stroke-[3]" />
                    </button>
                  </div>
                );
              })}

              {activeQuestion.options.length < 6 && (
                <div className="pt-1 flex justify-center">
                  <button
                    type="button"
                    onClick={handleAddOption}
                    className="flex items-center gap-2 rounded-full border border-blue-200 bg-white px-5 py-2 text-xs font-semibold text-blue-600 shadow-xs hover:bg-blue-50 transition cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                    <span>Tambah Opsi Jawaban</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Format Guide Modal */}
      {showFormatGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="size-5 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-800">
                  Panduan Format Dokumen Word CBT
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowFormatGuide(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="text-xs text-slate-600 space-y-3 leading-relaxed">
              <p>
                Setiap butir soal ditulis berurutan dengan format tag sebagai berikut:
              </p>

              <div className="rounded-xl bg-slate-900 text-slate-100 p-3.5 font-mono text-[11px] space-y-1">
                <div className="text-emerald-400">Q1&gt;: Teks pertanyaan soal di sini...</div>
                <div className="text-sky-300">A&gt;: Opsi jawaban pertama (diterjemahkan sebagai A)</div>
                <div className="text-sky-300">A&gt;: Opsi jawaban kedua (diterjemahkan sebagai B)</div>
                <div className="text-sky-300">A&gt;: Opsi jawaban ketiga (diterjemahkan sebagai C)</div>
                <div className="text-sky-300">A&gt;: Opsi jawaban keempat (diterjemahkan sebagai D)</div>
                <div className="text-sky-300">A&gt;: Opsi jawaban kelima (diterjemahkan sebagai E)</div>
                <div className="text-amber-300">PT&gt;: 2</div>
                <div className="text-slate-400">PF&gt;: 0</div>
                <div className="text-pink-400 font-bold">K&gt;: B</div>
              </div>

              <div className="space-y-1.5 pt-1 text-[11px]">
                <div>
                  <strong className="text-slate-800">Q / Q1:</strong> Pertanyaan soal.
                </div>
                <div>
                  <strong className="text-slate-800">A:</strong> Opsi jawaban (semua baris opsi menggunakan prefix <code className="bg-slate-100 px-1 rounded">A&gt;:</code>, urutan baris ke-1 sampai ke-5 secara otomatis menjadi pilihan A, B, C, D, E).
                </div>
                <div>
                  <strong className="text-slate-800">PT:</strong> Point if True (skor jika siswa menjawab benar, default: 2).
                </div>
                <div>
                  <strong className="text-slate-800">PF:</strong> Point if False (skor jika salah, default: 0).
                </div>
                <div>
                  <strong className="text-slate-800">K:</strong> Kunci Jawaban. Mengacu ke huruf opsi (misal <code className="bg-slate-100 px-1 rounded">K&gt;: B</code> berarti baris <code className="bg-slate-100 px-1 rounded">A&gt;:</code> kedua adalah kunci yang benar).
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <a
                href="/api/guru/quizzes/template"
                download="Template_Soal_CBT.docx"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <Download className="size-3.5 text-blue-600" />
                <span>Unduh Contoh (.docx)</span>
              </a>
              <button
                type="button"
                onClick={() => setShowFormatGuide(false)}
                className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
