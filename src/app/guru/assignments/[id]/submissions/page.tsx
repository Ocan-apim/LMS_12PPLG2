/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Users,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  ExternalLink,
  Send,
  MessageSquare,
  Search,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Download,
  Lock,
  GraduationCap,
  Paperclip,
  Check,
} from "lucide-react";
import { Button, Badge } from "@/components/ui";

interface StudentItem {
  _id: string;
  name: string;
  email: string;
  nisn?: string;
}

interface PrivateComment {
  _id?: string;
  senderName: string;
  senderRole: string;
  message: string;
  createdAt: string;
}

interface SubmissionAttachment {
  name: string;
  url: string;
  type: string;
  size?: string;
}

interface QuizAnswerItem {
  questionId: string;
  questionType?: "pilihan_ganda" | "essay";
  answer: number | string | null;
  isCorrect?: boolean;
  isAnswered?: boolean;
  isGraded?: boolean;
  scoreAwarded?: number | null;
  maxPoints?: number;
  pointsFalse?: number;
}

interface QuizQuestionInfo {
  id: string;
  type: "pilihan_ganda" | "essay";
  question: string;
  imageUrl?: string;
  options: string[];
  correctAnswer: number | string;
  points: number;
  pointsFalse?: number;
}

interface QuizInfo {
  _id: string;
  title: string;
  durationSeconds?: number;
  totalPoints: number;
  maxRawScore?: number;
  objectiveMaxRawScore?: number;
  essayMaxRawScore?: number;
  hasEssayQuestions?: boolean;
  questions: QuizQuestionInfo[];
}

interface SubmissionData {
  submissionId: string | null;
  student: StudentItem;
  hasSubmitted: boolean;
  status: "turned_in" | "late" | "graded" | "assigned";
  gradingStatus?: "not_started" | "pending_manual" | "completed" | "invalid_max_score";
  isPendingManual?: boolean;
  score: number | null;
  rawScore?: number | null;
  maxRawScore?: number;
  normalizedScore?: number | null;
  provisionalScore?: number | null;
  objectiveRawScore?: number | null;
  essayRawScore?: number | null;
  draftScore: number | null;
  feedback: string;
  privateComments: PrivateComment[];
  attachments: SubmissionAttachment[];
  content?: string;
  quizAnswers?: QuizAnswerItem[];
  submittedAt: string | null;
  gradedAt: string | null;
}

interface AssignmentInfo {
  _id: string;
  title: string;
  type?: string;
  instructions?: string;
  maxScore: number;
  maxRawScore?: number;
  dueDate?: string;
  className: string;
  quiz?: QuizInfo | null;
}

export default function GoogleClassroomSubmissionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const [assignment, setAssignment] = useState<AssignmentInfo | null>(null);
  const [items, setItems] = useState<SubmissionData[]>([]);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter & Selected student
  const [filterTab, setFilterTab] = useState<"all" | "turned_in" | "graded" | "assigned">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  // Right Panel Grading State
  const [currentScore, setCurrentScore] = useState<string>("");
  const [currentFeedback, setCurrentFeedback] = useState<string>("");
  const [editingQuizAnswers, setEditingQuizAnswers] = useState<QuizAnswerItem[]>([]);
  const [savingGrade, setSavingGrade] = useState(false);
  const [saveNotification, setSaveNotification] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        setError(null);
        const res = await fetch(`/api/guru/assignments/${id}/submissions`);
        const json = await res.json();
        if (json.success) {
          setAssignment(json.data.assignment);
          setItems(json.data.items || []);
          setIsReadOnly(
            Boolean(
              json.data.isReadOnly ||
                ["admin", "kepsek", "kurikulum"].includes(
                  json.data.currentUserRole || ""
                )
            )
          );
          if (json.data.items && json.data.items.length > 0) {
            const urlParams =
              typeof window !== "undefined"
                ? new URLSearchParams(window.location.search)
                : null;
            const requestedStudentId = urlParams?.get("studentId");
            const requestedSubmissionId = urlParams?.get("submissionId");
            const matchedItem = json.data.items.find(
              (item: SubmissionData) =>
                (requestedSubmissionId &&
                  String(item.submissionId || "") === requestedSubmissionId) ||
                (requestedStudentId &&
                  String(item.student?._id || "") === requestedStudentId)
            );
            setSelectedStudentId(
              matchedItem
                ? matchedItem.student._id
                : json.data.items[0].student._id
            );
          }
        } else {
          setError(json.message || "Gagal memuat data submisi");
        }
      } catch (err) {
        console.error("Gagal memuat data submisi:", err);
        setError("Terjadi kesalahan jaringan saat memuat data pengumpulan");
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [id]);

  // When selected student changes, populate right-panel grading form
  const selectedItem = items.find((i) => i.student._id === selectedStudentId);

  useEffect(() => {
    if (selectedItem) {
      if (selectedItem.score !== null && selectedItem.score !== undefined) {
        setCurrentScore(String(selectedItem.score));
      } else if (selectedItem.draftScore !== null && selectedItem.draftScore !== undefined) {
        setCurrentScore(String(selectedItem.draftScore));
      } else {
        setCurrentScore("");
      }
      setCurrentFeedback(selectedItem.feedback || "");
      setEditingQuizAnswers(selectedItem.quizAnswers || []);
    }
  }, [selectedStudentId, selectedItem]);

  function handleEssayScoreChange(questionId: string, newPoints: number, maxPoints: number) {
    if (isReadOnly) return;
    const safeVal = Number.isFinite(newPoints) ? newPoints : 0;
    const clamped = Math.max(0, Math.min(safeVal, maxPoints));
    setEditingQuizAnswers((prev) => {
      const existing = prev.find((a) => a.questionId === questionId);
      let updated: QuizAnswerItem[];
      if (existing) {
        updated = prev.map((a) =>
          a.questionId === questionId
            ? {
                ...a,
                questionType: "essay",
                scoreAwarded: clamped,
                isGraded: true,
                isCorrect: clamped > 0,
              }
            : a
        );
      } else {
        updated = [
          ...prev,
          {
            questionId,
            questionType: "essay",
            answer: "",
            scoreAwarded: clamped,
            isGraded: true,
            isCorrect: clamped > 0,
          },
        ];
      }
      // Recompute suggested normalized 0-100 score ONLY if not already published
      if (selectedItem?.status !== "graded") {
        const totalRawFromQuestions = updated.reduce(
          (sum, a) => sum + (typeof a.scoreAwarded === "number" ? a.scoreAwarded : 0),
          0
        );
        const maxRaw =
          assignment?.quiz?.maxRawScore ||
          assignment?.maxRawScore ||
          assignment?.quiz?.totalPoints ||
          100;
        const norm =
          maxRaw > 0
            ? Math.round(
                (Math.max(0, Math.min(100, (totalRawFromQuestions / maxRaw) * 100)) +
                  Number.EPSILON) *
                  100
              ) / 100
            : 0;
        setCurrentScore(String(norm));
      }
      return updated;
    });
  }

  // Counts
  const totalCount = items.length;
  const turnedInCount = items.filter(
    (i) => i.status === "turned_in" || i.status === "late"
  ).length;
  const gradedCount = items.filter((i) => i.status === "graded").length;
  const assignedCount = items.filter((i) => i.status === "assigned").length;

  // Filtered student roster
  const filteredItems = items.filter((item) => {
    const matchSearch =
      item.student.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.student.nisn && item.student.nisn.includes(searchQuery));

    if (!matchSearch) return false;

    if (filterTab === "turned_in") {
      return item.status === "turned_in" || item.status === "late";
    }
    if (filterTab === "graded") {
      return item.status === "graded";
    }
    if (filterTab === "assigned") {
      return item.status === "assigned";
    }
    return true;
  });

  // Navigate students
  const currentIndex = filteredItems.findIndex(
    (i) => i.student._id === selectedStudentId
  );
  function handlePrevStudent() {
    if (currentIndex > 0) {
      setSelectedStudentId(filteredItems[currentIndex - 1].student._id);
    }
  }
  function handleNextStudent() {
    if (currentIndex < filteredItems.length - 1) {
      setSelectedStudentId(filteredItems[currentIndex + 1].student._id);
    }
  }

  // Submit Grade (Kembalikan Nilai)
  async function handleSaveGrade(asDraft = false) {
    if (!selectedItem || !assignment || isReadOnly) return;
    setSavingGrade(true);
    setSaveNotification(null);

    const subId = selectedItem.submissionId || "new";
    const numericScore = currentScore === "" ? undefined : Number(currentScore);

    try {
      const payload: Record<string, unknown> = {
        assignmentId: assignment._id,
        studentId: selectedItem.student._id,
        feedback: currentFeedback,
        quizAnswers: editingQuizAnswers,
        asDraft,
        publish: !asDraft,
      };

      if (asDraft) {
        payload.draftScore = numericScore;
      } else {
        payload.score = numericScore;
        payload.status = "graded";
      }

      const res = await fetch(`/api/guru/submissions/${subId}/grade`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success) {
        setSaveNotification(
          asDraft
            ? "Progress penilaian disimpan (belum diterbitkan ke siswa)"
            : "Nilai akhir berhasil diterbitkan ke siswa!"
        );
        // Update local state from authoritative backend response
        const savedSub = json.data;
        setItems((prev) =>
          prev.map((i) => {
            if (i.student._id === selectedItem.student._id) {
              return {
                ...i,
                submissionId: savedSub._id,
                status: savedSub.status || (asDraft ? i.status : "graded"),
                gradingStatus: savedSub.gradingStatus || i.gradingStatus,
                isPendingManual: savedSub.gradingStatus === "pending_manual",
                score:
                  savedSub.score !== undefined
                    ? savedSub.score
                    : asDraft
                      ? i.score
                      : (numericScore ?? null),
                rawScore:
                  savedSub.rawScore !== undefined ? savedSub.rawScore : i.rawScore,
                maxRawScore:
                  savedSub.maxRawScore !== undefined
                    ? savedSub.maxRawScore
                    : i.maxRawScore,
                normalizedScore:
                  savedSub.normalizedScore !== undefined
                    ? savedSub.normalizedScore
                    : i.normalizedScore,
                provisionalScore:
                  savedSub.provisionalScore !== undefined
                    ? savedSub.provisionalScore
                    : i.provisionalScore,
                draftScore:
                  savedSub.draftScore !== undefined
                    ? savedSub.draftScore
                    : asDraft
                      ? (numericScore ?? null)
                      : null,
                feedback: currentFeedback,
                quizAnswers: savedSub.quizAnswers || editingQuizAnswers,
              };
            }
            return i;
          })
        );
        if (savedSub?.normalizedScore !== undefined && savedSub?.normalizedScore !== null) {
          setCurrentScore(String(savedSub.normalizedScore));
        }
        setTimeout(() => setSaveNotification(null), 3000);
      } else {
        alert(json.message || "Gagal menyimpan nilai");
      }
    } catch {
      alert("Terjadi kesalahan sistem saat menyimpan nilai");
    } finally {
      setSavingGrade(false);
    }
  }



  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-16 rounded-2xl bg-card/60" />
        <div className="grid grid-cols-12 gap-4 h-[750px]">
          <div className="col-span-3 rounded-2xl bg-card/60" />
          <div className="col-span-6 rounded-2xl bg-card/60" />
          <div className="col-span-3 rounded-2xl bg-card/60" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center max-w-lg mx-auto mt-12">
        <h2 className="text-base font-bold text-red-900">Gagal Memuat Submisi</h2>
        <p className="mt-2 text-xs text-red-600">{error}</p>
        <button
          onClick={() => window.location.reload()}
          className="mt-4 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 transition"
        >
          Coba Lagi
        </button>
      </div>
    );
  }

  if (!assignment) {
    return (
      <div className="rounded-2xl border border-border bg-card p-12 text-center">
        <h2 className="text-xl font-bold">Data tidak ditemukan</h2>
        <Link href="/guru/assignments" className="mt-4 inline-block">
          <Button variant="outline">Kembali ke Daftar Tugas</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-5.5rem)] space-y-3">
      {/* Google Classroom Top Bar matching Image 4 */}
      <div className="flex shrink-0 items-center justify-between rounded-2xl border border-border bg-card px-4 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <Link
            href={`/guru/assignments/${id}`}
            className="flex size-9 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            title="Kembali ke Detail Tugas"
          >
            <ArrowLeft className="size-4" />
          </Link>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-sm text-foreground sm:text-base line-clamp-1">
                {assignment.title}
              </h1>
              <span className="hidden sm:inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                {assignment.className}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Maksimal {assignment.maxScore} Poin • Batas:{" "}
              {assignment.dueDate
                ? new Date(assignment.dueDate).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "Tanpa batas"}
            </p>
          </div>
        </div>

        {/* Status Counters & Prev/Next Student Navigation */}
        <div className="flex items-center gap-4">
          <div className="hidden md:flex items-center gap-2 text-xs">
            <span className="rounded-lg bg-muted px-2.5 py-1 font-semibold text-foreground">
              {turnedInCount} Diserahkan
            </span>
            <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
              {gradedCount} Dinilai
            </span>
            <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
              {assignedCount} Belum
            </span>
          </div>

          <div className="flex items-center gap-1 border-l border-border pl-3">
            <button
              onClick={handlePrevStudent}
              disabled={currentIndex <= 0}
              className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted disabled:opacity-30 transition-colors"
              title="Siswa Sebelumnya"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="text-xs font-mono text-muted-foreground">
              {currentIndex + 1}/{filteredItems.length}
            </span>
            <button
              onClick={handleNextStudent}
              disabled={currentIndex >= filteredItems.length - 1}
              className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted disabled:opacity-30 transition-colors"
              title="Siswa Berikutnya"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 3-Panel Google Classroom Layout */}
      <div className="grid grid-cols-12 gap-3 flex-1 min-h-0">
        {/* PANEL 1: Left Roster List (3 Cols) */}
        <div className="col-span-12 lg:col-span-3 flex flex-col rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
          {/* Filter Tabs matching Google Classroom */}
          <div className="p-3 border-b border-border space-y-2 shrink-0">
            <div className="flex items-center gap-1 overflow-x-auto text-[11px] font-semibold pb-1">
              <button
                onClick={() => setFilterTab("all")}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  filterTab === "all"
                    ? "bg-blue-600 text-white"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                Semua ({totalCount})
              </button>
              <button
                onClick={() => setFilterTab("turned_in")}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  filterTab === "turned_in"
                    ? "bg-blue-600 text-white"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                Diserahkan ({turnedInCount})
              </button>
              <button
                onClick={() => setFilterTab("graded")}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  filterTab === "graded"
                    ? "bg-blue-600 text-white"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                Dinilai ({gradedCount})
              </button>
              <button
                onClick={() => setFilterTab("assigned")}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  filterTab === "assigned"
                    ? "bg-blue-600 text-white"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                Belum ({assignedCount})
              </button>
            </div>

            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
              <input
                type="text"
                placeholder="Cari siswa atau NISN..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Student Roster List Items */}
          <div className="flex-1 overflow-y-auto divide-y divide-border">
            {filteredItems.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground font-medium">
                {items.length === 0
                  ? "Belum ada pengumpulan tugas."
                  : "Tidak ada siswa yang sesuai."}
              </div>
            ) : (
              filteredItems.map((item) => {
                const isSelected = item.student._id === selectedStudentId;
                const isGraded = item.status === "graded";
                const isLate = item.status === "late";
                const isTurnedIn = item.status === "turned_in";

                return (
                  <div
                    key={item.student._id}
                    onClick={() => setSelectedStudentId(item.student._id)}
                    className={`flex items-center justify-between p-3 text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-blue-50/80 dark:bg-blue-950/40 border-l-4 border-blue-600"
                        : "hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <div
                        className={`flex size-8 shrink-0 items-center justify-center rounded-full font-bold text-xs ${
                          isSelected
                            ? "bg-blue-600 text-white"
                            : "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                        }`}
                      >
                        {item.student.name.charAt(0)}
                      </div>
                      <div className="truncate">
                        <p
                          className={`font-semibold truncate ${
                            isSelected ? "text-blue-700 dark:text-blue-300" : "text-foreground"
                          }`}
                        >
                          {item.student.name}
                        </p>
                        <p className="text-[10px] text-muted-foreground font-mono">
                          NISN: {item.student.nisn || "-"}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 ml-2">
                      {item.isPendingManual || item.gradingStatus === "pending_manual" ? (
                        <div className="text-right">
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            Perlu Nilai Essay
                          </span>
                          {typeof item.rawScore === "number" && (
                            <p className="text-[10px] font-semibold text-muted-foreground mt-0.5">
                              Mentah: {item.rawScore}/{item.maxRawScore ?? assignment.maxRawScore ?? 100}
                            </p>
                          )}
                        </div>
                      ) : isGraded ? (
                        <div className="text-right">
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            {item.normalizedScore ?? item.score}/100
                          </span>
                          {assignment.type === "kuis" &&
                            typeof item.rawScore === "number" &&
                            typeof item.maxRawScore === "number" && (
                              <p className="text-[10px] font-semibold text-muted-foreground">
                                Mentah: {item.rawScore}/{item.maxRawScore}
                              </p>
                            )}
                        </div>
                      ) : isLate ? (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                          Terlambat
                        </span>
                      ) : isTurnedIn ? (
                        <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                          Diserahkan
                        </span>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">
                          Belum
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* PANEL 2: Center Submission Viewer (6 Cols) */}
        <div className="col-span-12 lg:col-span-6 flex flex-col rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
          {selectedItem ? (
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Student Header Info */}
              <div className="flex items-center justify-between border-b border-border pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex size-11 items-center justify-center rounded-full bg-blue-600 text-white font-bold text-base">
                    {selectedItem.student.name.charAt(0)}
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-foreground">
                      {selectedItem.student.name}
                    </h2>
                    <p className="text-xs text-muted-foreground font-mono">
                      NISN: {selectedItem.student.nisn || "-"} • {selectedItem.student.email}
                    </p>
                  </div>
                </div>

                <div>
                  {selectedItem.status === "graded" ? (
                    <Badge variant="green" className="font-bold">
                      Sudah Dinilai
                    </Badge>
                  ) : selectedItem.status === "late" ? (
                    <Badge variant="orange" className="font-bold">
                      Diserahkan Terlambat
                    </Badge>
                  ) : selectedItem.status === "turned_in" ? (
                    <Badge variant="blue" className="font-bold">
                      Diserahkan
                    </Badge>
                  ) : (
                    <Badge variant="gray" className="font-bold">
                      Belum Mengumpulkan
                    </Badge>
                  )}
                </div>
              </div>

              {/* Submission Timestamp */}
              {selectedItem.submittedAt && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Clock className="size-3.5" />
                  <span>
                    Dikirim pada{" "}
                    {new Date(selectedItem.submittedAt).toLocaleDateString("id-ID", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              )}

              {/* Student Work: Not Submitted State */}
              {!selectedItem.hasSubmitted && (
                <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/20 p-12 text-center space-y-2">
                  <Clock className="size-10 text-muted-foreground/60" />
                  <h3 className="font-semibold text-sm text-foreground">
                    Siswa Belum Menyerahkan Tugas
                  </h3>
                  <p className="max-w-xs text-xs text-muted-foreground">
                    Siswa ini belum mengunggah dokumen atau menyelesaikan penugasan ini. Anda tetap dapat memberikan nilai atau komentar pribadi di panel kanan.
                  </p>
                </div>
              )}

              {/* Student Work: Attachments list */}
              {selectedItem.hasSubmitted && (
                <div className="space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Dokumen & Lampiran Tugas Siswa
                  </h3>

                  {selectedItem.attachments && selectedItem.attachments.length > 0 ? (
                    <div className="space-y-2">
                      {selectedItem.attachments.map((att, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-3 text-xs transition-colors hover:bg-muted/40"
                        >
                          <div className="flex items-center gap-3 truncate">
                            <FileText className="size-5 text-blue-600 shrink-0" />
                            <div className="truncate">
                              <p className="font-semibold text-foreground truncate">
                                {att.name}
                              </p>
                              <p className="text-[11px] text-muted-foreground truncate">
                                {att.size || "Berkas Siswa"}
                              </p>
                            </div>
                          </div>

                          <a
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-900/60 transition-colors"
                          >
                            <span>Buka Lampiran</span>
                            <ExternalLink className="size-3" />
                          </a>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">
                      Tidak ada berkas file yang dilampirkan siswa.
                    </p>
                  )}

                  {/* Student Text Answer / Notes */}
                  {selectedItem.content && (
                    <div className="space-y-2 pt-3 border-t border-border">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Catatan / Jawaban Teks Siswa
                      </h4>
                      <div className="rounded-xl border border-border bg-background p-4 text-xs text-foreground whitespace-pre-line leading-relaxed">
                        {selectedItem.content}
                      </div>
                    </div>
                  )}

                  {/* Quiz Review & Per-Question Essay Grading - Only displayed when assignment is a Quiz */}
                  {assignment.type === "kuis" &&
                    ((assignment.quiz?.questions && assignment.quiz.questions.length > 0) ||
                      (selectedItem.quizAnswers && selectedItem.quizAnswers.length > 0)) && (
                    <div className="space-y-4 pt-4 border-t border-border">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            Lembar Jawaban & Kuis Siswa
                          </h4>
                          <p className="text-[11px] text-muted-foreground">
                            Pilihan ganda dinilai otomatis. Berikan penilaian manual untuk soal essay di bawah.
                          </p>
                        </div>
                        {assignment.quiz && (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                            {assignment.quiz.questions.length} Soal
                          </span>
                        )}
                      </div>

                      <div className="space-y-3">
                        {assignment.quiz?.questions ? (
                          assignment.quiz.questions.map((q, idx) => {
                            const studentAns =
                              editingQuizAnswers.find((a) => a.questionId === q.id) ||
                              selectedItem.quizAnswers?.find((a) => a.questionId === q.id);
                            const isMCQ = q.type === "pilihan_ganda";
                            const isEssayGraded =
                              !isMCQ &&
                              studentAns &&
                              typeof studentAns.scoreAwarded === "number" &&
                              studentAns.isGraded !== false;
                            const currentAwarded = isMCQ
                              ? (studentAns?.scoreAwarded ??
                                (studentAns?.isCorrect ? q.points : (q.pointsFalse ?? 0)))
                              : isEssayGraded
                                ? Number(studentAns?.scoreAwarded)
                                : 0;

                            return (
                              <div
                                key={q.id || idx}
                                className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-2xs"
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="flex items-start gap-2.5">
                                    <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-bold text-foreground">
                                      {idx + 1}
                                    </span>
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                          {isMCQ ? "Pilihan Ganda" : "Essay / Uraian"}
                                        </span>
                                        <span className="text-[10px] text-muted-foreground">
                                          • PT: {q.points} Poin
                                          {isMCQ && q.pointsFalse !== undefined
                                            ? ` • PF: ${q.pointsFalse} Poin`
                                            : ""}
                                        </span>
                                      </div>
                                      <p className="text-xs font-medium text-foreground mt-1">
                                        {q.question}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="shrink-0">
                                    {isMCQ ? (
                                      studentAns?.isCorrect ? (
                                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                                          <Check className="size-3" /> Benar (+{currentAwarded} Poin)
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                                          <AlertCircle className="size-3" /> Salah ({currentAwarded} Poin)
                                        </span>
                                      )
                                    ) : (
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold ${
                                          isEssayGraded
                                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                            : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                                        }`}
                                      >
                                        {isEssayGraded
                                          ? `Nilai: ${currentAwarded}/${q.points}`
                                          : "Belum Dinilai"}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* MCQ Options */}
                                {isMCQ && q.options && (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                    {q.options.map((opt, optIdx) => {
                                      const isStudentChoice =
                                        studentAns?.answer !== undefined &&
                                        Number(studentAns.answer) === optIdx;
                                      const isKeyAnswer = Number(q.correctAnswer) === optIdx;

                                      let borderClass = "border-border bg-muted/10";
                                      let textClass = "text-foreground";
                                      let badgeLabel = null;

                                      if (isKeyAnswer) {
                                        borderClass =
                                          "border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40";
                                        textClass =
                                          "text-emerald-900 dark:text-emerald-200 font-semibold";
                                        badgeLabel = "Kunci Jawaban";
                                      }
                                      if (isStudentChoice && !isKeyAnswer) {
                                        borderClass =
                                          "border-rose-400 bg-rose-50/60 dark:bg-rose-950/40";
                                        textClass = "text-rose-900 dark:text-rose-200 font-semibold";
                                        badgeLabel = "Pilihan Siswa (Salah)";
                                      } else if (isStudentChoice && isKeyAnswer) {
                                        badgeLabel = "Pilihan Siswa (Tepat)";
                                      }

                                      return (
                                        <div
                                          key={optIdx}
                                          className={`flex items-center justify-between rounded-lg border p-2 text-xs transition-colors ${borderClass}`}
                                        >
                                          <div className="flex items-center gap-2 truncate">
                                            <span className="font-bold text-[11px] text-muted-foreground">
                                              {String.fromCharCode(65 + optIdx)}.
                                            </span>
                                            <span className={`truncate ${textClass}`}>{opt}</span>
                                          </div>
                                          {badgeLabel && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-background/80 shrink-0 ml-1">
                                              {badgeLabel}
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Essay Answer & Score Control */}
                                {!isMCQ && (
                                  <div className="space-y-2 pt-2 border-t border-border/60">
                                    <div>
                                      <label className="text-[11px] font-semibold text-muted-foreground">
                                        Jawaban Siswa:
                                      </label>
                                      <div className="mt-1 rounded-lg border border-border bg-muted/20 p-3 text-xs text-foreground whitespace-pre-line leading-relaxed">
                                        {studentAns?.answer ? (
                                          String(studentAns.answer)
                                        ) : (
                                          <span className="italic text-muted-foreground">
                                            Siswa tidak mengisi jawaban.
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    {q.correctAnswer && (
                                      <div className="text-[11px] text-muted-foreground bg-muted/30 rounded-lg p-2">
                                        <span className="font-semibold">Pedoman Penilaian:</span>{" "}
                                        {String(q.correctAnswer)}
                                      </div>
                                    )}

                                    {!isReadOnly && (
                                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                        <span className="text-xs font-semibold text-foreground">
                                          Beri Nilai Soal Ini:
                                        </span>
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => handleEssayScoreChange(q.id, 0, q.points)}
                                            className="rounded px-2 py-1 text-[11px] font-medium border border-border hover:bg-muted text-muted-foreground transition-colors"
                                          >
                                            0
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleEssayScoreChange(
                                                q.id,
                                                Math.round(q.points / 2),
                                                q.points
                                              )
                                            }
                                            className="rounded px-2 py-1 text-[11px] font-medium border border-border hover:bg-muted text-muted-foreground transition-colors"
                                          >
                                            50%
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleEssayScoreChange(q.id, q.points, q.points)
                                            }
                                            className="rounded px-2 py-1 text-[11px] font-medium border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 transition-colors"
                                          >
                                            Penuh ({q.points})
                                          </button>
                                          <div className="flex items-center gap-1 ml-1">
                                            <input
                                              type="number"
                                              min="0"
                                              max={q.points}
                                              value={currentAwarded}
                                              onChange={(e) =>
                                                handleEssayScoreChange(
                                                  q.id,
                                                  Number(e.target.value),
                                                  q.points
                                                )
                                              }
                                              className="w-14 rounded-lg border border-border bg-background p-1 text-center font-bold text-xs text-foreground focus:border-blue-500 focus:outline-none"
                                            />
                                            <span className="text-xs text-muted-foreground">
                                              / {q.points}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        ) : (
                          selectedItem.quizAnswers?.map((ans, idx) => (
                            <div
                              key={ans.questionId || idx}
                              className="flex items-center justify-between rounded-xl border border-border bg-card p-3 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-foreground">Soal {idx + 1}</span>
                                <span className="text-muted-foreground font-mono">
                                  Jawaban: {String(ans.answer)}
                                </span>
                              </div>
                              <div>
                                {ans.isCorrect ? (
                                  <Badge variant="green">Benar (+{ans.scoreAwarded || 10})</Badge>
                                ) : (
                                  <Badge variant="red">Salah (0)</Badge>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-center text-muted-foreground text-xs font-medium">
              {items.length === 0
                ? "Belum ada pengumpulan tugas."
                : "Pilih siswa dari daftar sebelah kiri untuk melihat hasil pengerjaan tugasnya."}
            </div>
          )}
        </div>

        {/* PANEL 3: Right Grading Panel (3 Cols) */}
        <div className="col-span-12 lg:col-span-3 flex flex-col rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
          {selectedItem ? (
            <div className="flex-1 flex flex-col overflow-y-auto p-4 space-y-5">
              {/* Grading Box */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Penilaian Nilai
                  </h3>
                  {selectedItem.status === "graded" && (
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      Telah Dinilai
                    </span>
                  )}
                </div>

                {/* Score Breakdown for Quizzes (PG Otomatis, Essay Manual, Status, Nilai Akhir) */}
                {assignment.type === "kuis" && (() => {
                  const pgMax = assignment.quiz?.objectiveMaxRawScore ?? 0;
                  const pgEarned = selectedItem.objectiveRawScore ?? 0;
                  const pgNormalized =
                    pgMax > 0 ? Math.round((pgEarned / pgMax) * 10000) / 100 : null;
                  const essayQuestions = (assignment.quiz?.questions || []).filter(
                    (q) => q.type === "essay"
                  );
                  const essayMax = assignment.quiz?.essayMaxRawScore ?? 0;
                  const essayAnswers = editingQuizAnswers.filter(
                    (a) => a.questionType === "essay"
                  );
                  const allEssaysGraded =
                    essayQuestions.length === 0 ||
                    essayQuestions.every((eq) => {
                      const ans = essayAnswers.find((a) => a.questionId === eq.id);
                      return (
                        ans &&
                        ans.scoreAwarded !== null &&
                        ans.scoreAwarded !== undefined &&
                        ans.isGraded !== false
                      );
                    });
                  const essayEarned = essayAnswers.reduce(
                    (sum, a) =>
                      sum + (typeof a.scoreAwarded === "number" ? a.scoreAwarded : 0),
                    0
                  );
                  const isPublishedToStudent = selectedItem.status === "graded";

                  return (
                    <div className="rounded-xl border border-blue-200/70 bg-blue-50/40 p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-600">
                          Nilai PG Otomatis:
                        </span>
                        <span className="font-bold text-slate-900">
                          {pgNormalized !== null ? `${pgNormalized} / 100` : "-"}{" "}
                          <span className="text-[10px] font-normal text-slate-500">
                            ({pgEarned}/{pgMax} poin)
                          </span>
                        </span>
                      </div>
                      {essayQuestions.length > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-600">
                            Nilai Essay Manual:
                          </span>
                          <span className="font-bold text-slate-900">
                            {allEssaysGraded
                              ? `${Math.round((essayEarned + Number.EPSILON) * 100) / 100} / ${essayMax} poin`
                              : "Menunggu penilaian"}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-600">
                          Status Penilaian:
                        </span>
                        <span
                          className={`font-bold ${
                            isPublishedToStudent
                              ? "text-emerald-700"
                              : allEssaysGraded
                                ? "text-blue-700"
                                : "text-amber-700"
                          }`}
                        >
                          {isPublishedToStudent
                            ? "Diterbitkan ke Siswa"
                            : allEssaysGraded
                              ? "Siap Diterbitkan (Draft)"
                              : "Menunggu Penilaian Essay"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-blue-100 pt-1.5">
                        <span className="font-semibold text-slate-600">
                          Nilai Akhir Siswa:
                        </span>
                        <span className="font-bold text-slate-900">
                          {isPublishedToStudent
                            ? `${selectedItem.score ?? 0} / 100`
                            : "Belum diterbitkan"}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-3">
                  <span className="text-xs font-semibold text-foreground">
                    {assignment.type === "kuis"
                      ? "Nilai Akhir yang Akan Ditampilkan (0-100):"
                      : "Nilai:"}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="0"
                      max={assignment.maxScore}
                      step="any"
                      value={currentScore}
                      disabled={isReadOnly}
                      onChange={(e) => setCurrentScore(e.target.value)}
                      placeholder="0"
                      className="w-20 rounded-lg border border-border bg-background p-1.5 text-center font-bold text-sm text-foreground focus:border-blue-500 focus:outline-none disabled:opacity-60"
                    />
                    <span className="text-xs font-bold text-muted-foreground">
                      / {assignment.maxScore}
                    </span>
                  </div>
                </div>

                {/* Feedback textarea */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-muted-foreground">
                    Catatan Koreksi / Feedback Guru
                  </label>
                  <textarea
                    rows={3}
                    value={currentFeedback}
                    disabled={isReadOnly}
                    onChange={(e) => setCurrentFeedback(e.target.value)}
                    placeholder={
                      isReadOnly
                        ? "Belum ada catatan feedback dari guru."
                        : "Tuliskan apresiasi atau saran perbaikan untuk siswa ini..."
                    }
                    className="w-full rounded-xl border border-border bg-background p-2.5 text-xs text-foreground focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60"
                  />
                </div>

                {/* Save Buttons or Read-Only Notice */}
                {isReadOnly ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center">
                    <p className="text-xs font-bold text-amber-800">
                      Mode Pratinjau (Baca-Saja)
                    </p>
                    <p className="mt-0.5 text-[11px] text-amber-700">
                      Anda melihat hasil pengumpulan dan nilai siswa dalam mode supervisi. Perubahan nilai dinonaktifkan.
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={savingGrade}
                      onClick={() => handleSaveGrade(true)}
                      className="flex-1 text-xs"
                    >
                      Simpan Progress
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={savingGrade}
                      onClick={() => handleSaveGrade(false)}
                      className="flex-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-xs"
                    >
                      {savingGrade
                        ? "Menyimpan..."
                        : assignment.type === "kuis"
                          ? "Publikasikan Nilai Akhir"
                          : "Kembalikan Nilai"}
                    </Button>
                  </div>
                )}

                {saveNotification && (
                  <div className="flex items-center gap-1.5 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 animate-in fade-in">
                    <Check className="size-3.5 shrink-0" />
                    <span>{saveNotification}</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground font-medium">
              {items.length === 0 ? "Belum ada pengumpulan tugas." : "Pilih siswa untuk menilai"}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
