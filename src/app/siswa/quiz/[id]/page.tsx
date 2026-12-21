"use client";

import { use, useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { getOptimizedImageUrl } from "@/lib/cloudinary-url";
import {
  ArrowLeft,
  Clock,
  Award,
  BookOpen,
  CheckCircle2,
  XCircle,
  AlertCircle,
  AlertTriangle,
  HelpCircle,
  Loader2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Play,
  Info,
  LogOut,
  Maximize2,
  CloudCheck,
  CloudOff,
  Save,
} from "lucide-react";
import { ThreadedComments, type CommentItem } from "@/components/comments/ThreadedComments";
import { useQuizLock } from "@/components/quiz/QuizLockContext";
import { SanitizedRichText } from "@/components/quiz/SanitizedRichText";

interface PageProps {
  params: Promise<{ id: string }>;
}

interface Question {
  id: string;
  type: string;
  question: string;
  imageUrl?: string;
  options: string[];
  points: number;
  pointsFalse?: number;
}

interface QuizResult {
  score: number | null;
  maxScore: number;
  rawScore?: number;
  maxRawScore?: number;
  normalizedScore?: number | null;
  provisionalScore?: number | null;
  objectiveRawScore?: number | null;
  essayRawScore?: number | null;
  gradingStatus?: "not_started" | "pending_manual" | "completed" | "invalid_max_score";
  isPendingManual?: boolean;
  feedback?: string | null;
  correctCount: number | null;
  incorrectCount: number | null;
  pendingEssayCount?: number;
  totalQuestions: number;
  submittedAt?: string;
  attemptStatus?: string;
  terminationReason?: "normal_submit" | "violation_limit" | "explicit_exit" | "time_expired" | null;
  violationCount?: number;
  maxViolations?: number;
}

interface QuizData {
  _id: string;
  assignmentId?: string | null;
  title: string;
  description?: string;
  durationSeconds: number;
  totalPoints: number;
  maxRawScore?: number;
  hasEssayQuestions?: boolean;
  totalQuestions: number;
  courseClass: {
    _id: string;
    name: string;
    subjectName?: string;
    bannerColor: string;
  };
  isStaffView?: boolean;
  isArchivedClass?: boolean;
  isReadOnly?: boolean;
  currentUserRole?: string;
  currentUserId?: string;
  comments?: CommentItem[];
  isStarted: boolean;
  startedAt?: string | null;
  remainingSeconds: number;
  isCompleted: boolean;
  attemptStatus?: string | null;
  terminationReason?: "normal_submit" | "violation_limit" | "explicit_exit" | "time_expired" | null;
  violationCount?: number;
  maxViolations?: number;
  savedAnswers?: Record<string, number | string>;
  lastSavedAt?: string | null;
  questions?: Question[];
  result?: QuizResult;
}

function formatDurationLabel(seconds: number): string {
  const safe = Math.max(1, Number(seconds) || 60);
  if (safe < 60) {
    return `${safe} Detik`;
  }
  const mins = Math.round((safe / 60) * 10) / 10;
  return `${mins} Menit`;
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  }
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

export default function SiswaQuizTakePage({ params }: PageProps) {
  const { id } = use(params);
  const { setQuizExamLocked } = useQuizLock();

  const [quiz, setQuiz] = useState<QuizData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusCode, setStatusCode] = useState<number | null>(null);

  // Exam & UI states
  const [viewMode, setViewMode] = useState<"intro" | "taking" | "result">("intro");
  const [quizComments, setQuizComments] = useState<CommentItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number | string>>({});
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [result, setResult] = useState<QuizResult | null>(null);

  // Violation & security states
  const [violationCount, setViolationCount] = useState<number>(0);
  const [maxViolations, setMaxViolations] = useState<number>(3);
  const [warningModalInfo, setWarningModalInfo] = useState<{
    count: number;
    max: number;
    reasonText: string;
  } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Autosave states
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [lastSavedLabel, setLastSavedLabel] = useState<string | null>(null);
  const [submitErrorBanner, setSubmitErrorBanner] = useState<string | null>(null);

  // Dialog refs (native <dialog> modals per modern-web-guidance)
  const submitDialogRef = useRef<HTMLDialogElement | null>(null);
  const exitDialogRef = useRef<HTMLDialogElement | null>(null);
  const warningDialogRef = useRef<HTMLDialogElement | null>(null);

  // Refs for authoritative timer, deduplication, and latest answers
  const answersRef = useRef<Record<string, number | string>>({});
  const dirtyRef = useRef<boolean>(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expiresAtMsRef = useRef<number>(0);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isTerminatingRef = useRef<boolean>(false);
  const isDepartedRef = useRef<boolean>(false);
  const lastViolationClientTsRef = useRef<number>(0);
  const wasFullscreenRef = useRef<boolean>(false);
  const examGraceUntilRef = useRef<number>(0);
  const blurCheckTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingWarningRef = useRef<{ count: number; max: number; reasonText: string } | null>(null);
  const viewModeRef = useRef<"intro" | "taking" | "result">("intro");
  const startingRef = useRef<boolean>(false);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  const serializeAnswers = useCallback((map: Record<string, number | string>) => {
    return Object.entries(map).map(([questionId, answer]) => ({
      questionId,
      answer,
    }));
  }, []);

  const exitFullscreenSafely = useCallback(() => {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    wasFullscreenRef.current = false;
    setIsFullscreen(false);
  }, []);

  const transitionToResult = useCallback(
    (finalResult: QuizResult) => {
      isTerminatingRef.current = true;
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      if (blurCheckTimeoutRef.current) clearTimeout(blurCheckTimeoutRef.current);

      submitDialogRef.current?.close();
      exitDialogRef.current?.close();
      warningDialogRef.current?.close();

      setQuizExamLocked(false);
      exitFullscreenSafely();

      setResult(finalResult);
      if (typeof finalResult.violationCount === "number") {
        setViolationCount(finalResult.violationCount);
      }
      setTimeLeft(0);
      setQuiz((prev) =>
        prev
          ? {
              ...prev,
              isCompleted: true,
              isStarted: false,
              remainingSeconds: 0,
              terminationReason: finalResult.terminationReason ?? prev.terminationReason,
              attemptStatus: finalResult.attemptStatus ?? prev.attemptStatus,
              violationCount: finalResult.violationCount ?? prev.violationCount,
              result: finalResult,
            }
          : prev
      );
      setViewMode("result");
    },
    [exitFullscreenSafely, setQuizExamLocked]
  );

  // Sync LMS shell navigation lock with active taking state
  useEffect(() => {
    const locked = viewMode === "taking";
    setQuizExamLocked(locked);
    return () => {
      setQuizExamLocked(false);
    };
  }, [viewMode, setQuizExamLocked]);

  // Open warning dialog whenever warningModalInfo is set
  useEffect(() => {
    if (warningModalInfo && warningDialogRef.current && !warningDialogRef.current.open) {
      warningDialogRef.current.showModal();
    }
  }, [warningModalInfo]);

  // Fetch Quiz State from Server
  const fetchQuiz = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/siswa/quiz/${id}`, { cache: "no-store" });
      setStatusCode(res.status);

      if (!res.ok) {
        if (res.status === 403) {
          throw new Error("Akses ditolak: Anda tidak terdaftar di kelas kuis ini.");
        }
        if (res.status === 404) {
          throw new Error("Kuis tidak ditemukan atau belum diterbitkan.");
        }
        throw new Error("Gagal memuat kuis.");
      }

      const data = await res.json();
      if (data.success && data.data) {
        const qData: QuizData = data.data;
        setQuiz(qData);
        setQuizComments(qData.comments || []);
        setViolationCount(Number(qData.violationCount) || 0);
        setMaxViolations(Number(qData.maxViolations) || 3);

        if (qData.savedAnswers && typeof qData.savedAnswers === "object") {
          setAnswers(qData.savedAnswers);
          answersRef.current = qData.savedAnswers;
        }

        if (qData.result) {
          setResult(qData.result);
        }

        const searchParams = new URLSearchParams(window.location.search);
        const viewParam = searchParams.get("view") || searchParams.get("tab");

        if (qData.isCompleted) {
          isTerminatingRef.current = true;
          if (
            viewParam === "result" ||
            qData.terminationReason === "violation_limit" ||
            qData.terminationReason === "explicit_exit" ||
            qData.terminationReason === "time_expired"
          ) {
            setViewMode("result");
          } else {
            setViewMode("intro");
          }
        } else if (
          !qData.isStaffView &&
          !qData.isArchivedClass &&
          qData.isStarted &&
          qData.remainingSeconds > 0
        ) {
          // Active non-terminated attempt (e.g., after refresh or reconnect):
          // Enter locked exam mode immediately with server-authoritative remaining time & saved answers.
          isTerminatingRef.current = false;
          examGraceUntilRef.current = Date.now() + 1200;
          expiresAtMsRef.current = Date.now() + qData.remainingSeconds * 1000;
          setTimeLeft(qData.remainingSeconds);
          setViewMode("taking");
        } else {
          setTimeLeft(qData.remainingSeconds || qData.durationSeconds || 60);
          setViewMode("intro");
        }
      } else {
        throw new Error(data.message || "Gagal memproses data kuis.");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchQuiz();
    }, 0);
    return () => {
      clearTimeout(t);
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      if (blurCheckTimeoutRef.current) clearTimeout(blurCheckTimeoutRef.current);
    };
  }, [fetchQuiz]);

  // Autosave to backend
  const performAutosave = useCallback(
    async (force = false) => {
      if (viewModeRef.current !== "taking" || isTerminatingRef.current) return;
      if (!force && !dirtyRef.current) return;

      setSaveStatus("saving");
      try {
        const res = await fetch(`/api/siswa/quiz/${id}/autosave`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            answers: serializeAnswers(answersRef.current),
          }),
        });
        const json = await res.json();

        if (res.status === 409 && json?.autoFinalized && json?.data) {
          transitionToResult(json.data);
          return;
        }

        if (!res.ok || !json.success) {
          throw new Error(json.message || "Gagal menyimpan jawaban");
        }

        dirtyRef.current = false;
        setSaveStatus("saved");
        setLastSavedLabel(
          new Date().toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })
        );

        // Re-sync countdown with authoritative server remainingSeconds
        if (typeof json.data?.remainingSeconds === "number") {
          expiresAtMsRef.current = Date.now() + json.data.remainingSeconds * 1000;
          setTimeLeft(json.data.remainingSeconds);
          if (json.data.remainingSeconds <= 0) {
            // Trigger authoritative timeout submit via wall-clock countdown tick
            expiresAtMsRef.current = Date.now() - 1000;
          }
        }
        if (typeof json.data?.violationCount === "number") {
          setViolationCount(json.data.violationCount);
        }
      } catch {
        setSaveStatus("error");
      }
    },
    [id, serializeAnswers, transitionToResult]
  );

  // Schedule debounced autosave when answers change
  const scheduleAutosave = useCallback(
    (delayMs: number) => {
      dirtyRef.current = true;
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = setTimeout(() => {
        performAutosave(false);
      }, delayMs);
    },
    [performAutosave]
  );

  // Periodic autosave + online reconnect flush while in taking mode
  useEffect(() => {
    if (viewMode !== "taking") return;

    const periodicId = setInterval(() => {
      if (!isTerminatingRef.current) {
        performAutosave(true);
      }
    }, 15000);

    const handleOnline = () => {
      if (!isTerminatingRef.current) {
        performAutosave(true);
      }
    };

    window.addEventListener("online", handleOnline);
    return () => {
      clearInterval(periodicId);
      window.removeEventListener("online", handleOnline);
    };
  }, [viewMode, performAutosave]);

  // Authoritative submit handler (normal submit or timer expiration)
  const handleSubmitQuiz = useCallback(
    async (reason: "normal_submit" | "time_expired" = "normal_submit") => {
      if (isTerminatingRef.current) return;
      isTerminatingRef.current = true;
      setSubmitting(true);
      setSubmitErrorBanner(null);

      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);

      try {
        const res = await fetch(`/api/siswa/quiz/${id}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            answers: serializeAnswers(answersRef.current),
            reason,
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          isTerminatingRef.current = false;
          setSubmitErrorBanner(data.message || "Gagal mengumpulkan kuis. Silakan coba lagi.");
          submitDialogRef.current?.close();
          return;
        }

        transitionToResult(data.data);
      } catch {
        isTerminatingRef.current = false;
        setSubmitErrorBanner(
          "Koneksi terputus saat mengumpulkan kuis. Jawaban tersimpan aman — silakan coba lagi."
        );
        submitDialogRef.current?.close();
      } finally {
        setSubmitting(false);
      }
    },
    [id, serializeAnswers, transitionToResult]
  );

  // Explicit confirmed exit handler
  const handleConfirmExplicitExit = useCallback(async () => {
    if (isTerminatingRef.current) return;
    isTerminatingRef.current = true;
    setExiting(true);
    setSubmitErrorBanner(null);

    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);

    try {
      const res = await fetch(`/api/siswa/quiz/${id}/exit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirm: true,
          answers: serializeAnswers(answersRef.current),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        isTerminatingRef.current = false;
        setSubmitErrorBanner(json.message || "Gagal mengakhiri sesi kuis.");
        exitDialogRef.current?.close();
        return;
      }

      transitionToResult(json.data);
    } catch {
      isTerminatingRef.current = false;
      setSubmitErrorBanner("Terjadi kesalahan jaringan saat mengakhiri kuis. Silakan coba lagi.");
      exitDialogRef.current?.close();
    } finally {
      setExiting(false);
    }
  }, [id, serializeAnswers, transitionToResult]);

  // Authoritative wall-clock countdown (keeps ticking accurately even when tab is backgrounded)
  useEffect(() => {
    if (viewMode !== "taking") return;

    const tick = () => {
      if (isTerminatingRef.current) return;
      const rem = Math.max(0, Math.ceil((expiresAtMsRef.current - Date.now()) / 1000));
      setTimeLeft(rem);
      if (rem <= 0) {
        if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
        void handleSubmitQuiz("time_expired");
      }
    };

    tick();
    timerIntervalRef.current = setInterval(tick, 500);

    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [viewMode, handleSubmitQuiz]);

  // Report departure violation (deduplicated client-side & server-side)
  const reportDepartureViolation = useCallback(
    async (
      type: "visibility_hidden" | "window_blur" | "fullscreen_exit" | "tab_switch",
      reasonText: string
    ) => {
      if (viewModeRef.current !== "taking" || isTerminatingRef.current) return;
      const now = Date.now();
      // Grace period only suppresses transient blur/visibility events during fullscreen entry,
      // never an explicit fullscreen exit after fullscreen was already active.
      if (type !== "fullscreen_exit" && now < examGraceUntilRef.current) return;
      if (isDepartedRef.current) return;
      if (now - lastViolationClientTsRef.current < 2500) return;

      isDepartedRef.current = true;
      lastViolationClientTsRef.current = now;

      try {
        const res = await fetch(`/api/siswa/quiz/${id}/violation`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type,
            details: reasonText,
            answers: serializeAnswers(answersRef.current),
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success || !json.data) return;

        const outcome = json.data;
        if (typeof outcome.violationCount === "number") {
          setViolationCount(outcome.violationCount);
        }
        if (typeof outcome.maxViolations === "number") {
          setMaxViolations(outcome.maxViolations);
        }
        if (typeof outcome.remainingSeconds === "number" && !outcome.terminated) {
          expiresAtMsRef.current = Date.now() + outcome.remainingSeconds * 1000;
          setTimeLeft(outcome.remainingSeconds);
        }

        if (outcome.terminated && outcome.result) {
          transitionToResult(outcome.result);
          return;
        }

        if (!outcome.deduplicated && outcome.violationCount > 0) {
          const warnInfo = {
            count: outcome.violationCount,
            max: outcome.maxViolations || 3,
            reasonText,
          };
          if (document.hidden || !document.hasFocus()) {
            // Queue warning to display clearly right when student returns to the quiz tab
            pendingWarningRef.current = warnInfo;
          } else {
            setWarningModalInfo(warnInfo);
          }
        }
      } catch {
        // Network error while reporting violation; keep local departure latch until return
      }
    },
    [id, serializeAnswers, transitionToResult]
  );

  // Register visibility, focus/blur, fullscreen, beforeunload, and back-button guards in exam mode
  useEffect(() => {
    if (viewMode !== "taking") return;

    if (document.fullscreenElement) {
      wasFullscreenRef.current = true;
    }

    const handleReturnToQuiz = () => {
      if (blurCheckTimeoutRef.current) {
        clearTimeout(blurCheckTimeoutRef.current);
        blurCheckTimeoutRef.current = null;
      }
      isDepartedRef.current = false;
      if (pendingWarningRef.current && !isTerminatingRef.current) {
        setWarningModalInfo(pendingWarningRef.current);
        pendingWarningRef.current = null;
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        reportDepartureViolation(
          "visibility_hidden",
          "Anda terdeteksi berpindah tab atau menyembunyikan halaman kuis."
        );
      } else {
        handleReturnToQuiz();
      }
    };

    const onWindowBlur = () => {
      if (Date.now() < examGraceUntilRef.current || isTerminatingRef.current) return;
      if (blurCheckTimeoutRef.current) clearTimeout(blurCheckTimeoutRef.current);
      // Small delay prevents false positives from transient DOM focus changes inside the page
      blurCheckTimeoutRef.current = setTimeout(() => {
        if (!document.hasFocus() && viewModeRef.current === "taking" && !isTerminatingRef.current) {
          reportDepartureViolation(
            "window_blur",
            "Anda terdeteksi berpindah ke jendela atau aplikasi lain."
          );
        }
      }, 150);
    };

    const onWindowFocus = () => {
      handleReturnToQuiz();
    };

    const onFullscreenChange = () => {
      const activeFs = Boolean(document.fullscreenElement);
      setIsFullscreen(activeFs);
      if (activeFs) {
        wasFullscreenRef.current = true;
      } else if (wasFullscreenRef.current) {
        wasFullscreenRef.current = false;
        reportDepartureViolation(
          "fullscreen_exit",
          "Anda keluar dari mode layar penuh (fullscreen) saat kuis berlangsung."
        );
        // Reset departure latch shortly after fullscreen exit so returning stays interactive
        setTimeout(() => {
          if (!document.hidden && document.hasFocus()) {
            isDepartedRef.current = false;
          }
        }, 300);
      }
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isTerminatingRef.current && viewModeRef.current === "taking") {
        e.preventDefault();
        e.returnValue = "";
      }
    };

    // Intercept browser Back button during active exam and prompt explicit exit dialog
    window.history.pushState({ examLock: true }, "", window.location.href);
    const onPopState = () => {
      if (!isTerminatingRef.current && viewModeRef.current === "taking") {
        window.history.pushState({ examLock: true }, "", window.location.href);
        if (exitDialogRef.current && !exitDialogRef.current.open) {
          exitDialogRef.current.showModal();
        }
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("focus", onWindowFocus);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPopState);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", onWindowFocus);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState);
      if (blurCheckTimeoutRef.current) clearTimeout(blurCheckTimeoutRef.current);
    };
  }, [viewMode, reportDepartureViolation]);

  // Enter Fullscreen gracefully
  const handleEnterFullscreen = async () => {
    if (typeof document === "undefined" || !document.documentElement.requestFullscreen) return;
    try {
      examGraceUntilRef.current = Date.now() + 1200;
      await document.documentElement.requestFullscreen();
      wasFullscreenRef.current = true;
      setIsFullscreen(true);
    } catch {
      // Fullscreen may be blocked or unsupported; exam still runs normally
    }
  };

  // Start Quiz via POST /api/siswa/quiz/[id]/start
  const handleStartQuiz = async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    try {
      setLoading(true);
      setSubmitErrorBanner(null);
      examGraceUntilRef.current = Date.now() + 1500;

      // Attempt fullscreen within user gesture (gracefully ignored if unsupported)
      if (typeof document !== "undefined" && document.documentElement.requestFullscreen) {
        document.documentElement
          .requestFullscreen()
          .then(() => {
            wasFullscreenRef.current = true;
            setIsFullscreen(true);
          })
          .catch(() => {});
      }

      const res = await fetch(`/api/siswa/quiz/${id}/start`, {
        method: "POST",
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        exitFullscreenSafely();
        if ((data.alreadyFinalized || data.autoFinalized) && data.data) {
          transitionToResult(data.data);
          return;
        }
        throw new Error(data.message || "Gagal memulai kuis");
      }

      const startPayload = data.data;
      isTerminatingRef.current = false;
      isDepartedRef.current = false;
      expiresAtMsRef.current = Date.now() + (startPayload.remainingSeconds || 60) * 1000;
      setTimeLeft(startPayload.remainingSeconds || 60);
      setViolationCount(Number(startPayload.violationCount) || 0);
      setMaxViolations(Number(startPayload.maxViolations) || 3);

      if (startPayload.savedAnswers && typeof startPayload.savedAnswers === "object") {
        setAnswers(startPayload.savedAnswers);
        answersRef.current = startPayload.savedAnswers;
      }
      if (Array.isArray(startPayload.questions)) {
        setQuiz((prev) =>
          prev
            ? {
                ...prev,
                isStarted: true,
                startedAt: startPayload.startedAt,
                remainingSeconds: startPayload.remainingSeconds,
                questions: startPayload.questions,
              }
            : prev
        );
      }

      setCurrentIndex(0);
      setViewMode("taking");
    } catch (err: unknown) {
      setSubmitErrorBanner(
        err instanceof Error ? err.message : "Terjadi kesalahan saat memulai kuis"
      );
    } finally {
      startingRef.current = false;
      setLoading(false);
    }
  };

  // Select Option for MCQ
  const handleSelectOption = (questionId: string, optionIndex: number) => {
    setAnswers((prev) => {
      const next = { ...prev, [questionId]: optionIndex };
      answersRef.current = next;
      return next;
    });
    scheduleAutosave(500);
  };

  // Change Essay text
  const handleEssayChange = (questionId: string, text: string) => {
    setAnswers((prev) => {
      const next = { ...prev, [questionId]: text };
      answersRef.current = next;
      return next;
    });
    scheduleAutosave(1200);
  };

  // Render 403 Forbidden State
  if (statusCode === 403) {
    return (
      <div className="flex min-h-[500px] flex-col items-center justify-center gap-4 px-4 text-center">
        <div className="grid size-16 place-items-center rounded-2xl bg-amber-100 text-amber-700 shadow-sm">
          <ShieldAlert className="size-8" />
        </div>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-extrabold text-slate-900">
          Akses Terbatas (403)
        </h1>
        <p className="max-w-md text-sm text-slate-600">
          Anda tidak terdaftar sebagai peserta kelas mata pelajaran ini, sehingga tidak memiliki akses untuk mengerjakan kuis ini.
        </p>
        <Link
          href="/siswa/assignments"
          className="mt-2 inline-flex items-center gap-2 rounded-xl bg-[#674ce7] px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#563cd6]"
        >
          <ArrowLeft className="size-4" />
          Kembali ke Daftar Tugas
        </Link>
      </div>
    );
  }

  // Render 404 Not Found State
  if (statusCode === 404) {
    return (
      <div className="flex min-h-[500px] flex-col items-center justify-center gap-4 px-4 text-center">
        <div className="grid size-16 place-items-center rounded-2xl bg-slate-100 text-slate-500 shadow-sm">
          <AlertCircle className="size-8" />
        </div>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-extrabold text-slate-900">
          Kuis Tidak Ditemukan (404)
        </h1>
        <p className="max-w-md text-sm text-slate-600">
          Kuis ini mungkin belum diterbitkan oleh guru atau tautan yang Anda tuju tidak valid.
        </p>
        <Link
          href="/siswa/assignments"
          className="mt-2 inline-flex items-center gap-2 rounded-xl bg-[#674ce7] px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#563cd6]"
        >
          <ArrowLeft className="size-4" />
          Kembali ke Daftar Tugas
        </Link>
      </div>
    );
  }

  // Render Error State
  if (!loading && error && !quiz) {
    return (
      <div className="flex min-h-[500px] flex-col items-center justify-center gap-4 px-4 text-center">
        <div className="grid size-16 place-items-center rounded-2xl bg-red-100 text-red-600 shadow-sm">
          <AlertCircle className="size-8" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Gagal Memuat Kuis</h1>
        <p className="max-w-md text-sm text-slate-600">{error}</p>
        <button
          type="button"
          onClick={fetchQuiz}
          className="inline-flex items-center gap-2 rounded-xl bg-[#674ce7] px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#563cd6]"
        >
          <RefreshCw className="size-4" />
          Coba Lagi
        </button>
      </div>
    );
  }

  // Render Loading State
  if (loading || !quiz) {
    return (
      <div className="flex min-h-[500px] flex-col items-center justify-center gap-3">
        <Loader2 className="size-10 animate-spin text-[#674ce7]" />
        <p className="text-sm font-semibold text-slate-600">Menyiapkan kuis...</p>
      </div>
    );
  }

  const questions = quiz.questions || [];
  const currentQuestion = questions[currentIndex];
  const totalQuestions = questions.length || quiz.totalQuestions;
  const answeredCount = Object.values(answers).filter(
    (v) => v !== null && v !== undefined && !(typeof v === "string" && v.trim() === "")
  ).length;

  const terminationReason = result?.terminationReason || quiz.terminationReason || null;

  return (
    <div className="animate-fade-up px-2 pb-12">
      {/* 1. STAGE: QUIZ INTRO */}
      {viewMode === "intro" && (
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 hover:text-[#674ce7] cursor-pointer"
            >
              <ArrowLeft className="size-4" />
              Kembali
            </button>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#f4edff] px-3 py-1.5 text-xs font-bold text-[#674ce7]">
              <BookOpen className="size-3.5" />
              {quiz.courseClass.name}
            </span>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-8 shadow-sm text-center">
            <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-[#eee9ff] text-[#674ce7] shadow-sm">
              <HelpCircle className="size-8" />
            </div>

            <h1 className="mt-5 font-[family-name:var(--font-display)] text-2xl font-extrabold text-slate-900 sm:text-3xl">
              {quiz.title}
            </h1>
            <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
              {quiz.description ||
                "Kerjakan kuis dengan teliti dan jujur sebelum batas waktu berakhir."}
            </p>

            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-100 bg-[#fbf8ff] p-4 text-center">
                <Clock className="mx-auto size-5 text-[#674ce7]" />
                <p className="mt-2 text-[10px] font-extrabold uppercase tracking-wide text-slate-500">
                  Durasi Waktu
                </p>
                <p className="mt-0.5 font-[family-name:var(--font-display)] text-lg font-extrabold text-slate-800">
                  {formatDurationLabel(quiz.durationSeconds)}
                </p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-[#fbf8ff] p-4 text-center">
                <HelpCircle className="mx-auto size-5 text-[#674ce7]" />
                <p className="mt-2 text-[10px] font-extrabold uppercase tracking-wide text-slate-500">
                  Jumlah Soal
                </p>
                <p className="mt-0.5 font-[family-name:var(--font-display)] text-lg font-extrabold text-slate-800">
                  {quiz.totalQuestions} Soal
                </p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-[#fbf8ff] p-4 text-center">
                <Award className="mx-auto size-5 text-[#674ce7]" />
                <p className="mt-2 text-[10px] font-extrabold uppercase tracking-wide text-slate-500">
                  Total Poin Mentah
                </p>
                <p className="mt-0.5 font-[family-name:var(--font-display)] text-lg font-extrabold text-slate-800">
                  {quiz.maxRawScore ?? quiz.totalPoints} Poin
                </p>
                <p className="text-[10px] font-semibold text-slate-400">
                  Skala Nilai Akhir: 0 - 100
                </p>
              </div>
            </div>

            {/* Exam Security Rules Notice for Students */}
            {!quiz.isStaffView && !quiz.isCompleted && !quiz.isArchivedClass && (
              <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-left text-xs text-amber-900 space-y-1.5">
                <p className="font-extrabold flex items-center gap-1.5 text-amber-950">
                  <ShieldAlert className="size-4 text-amber-600 shrink-0" />
                  <span>Peraturan Mode Ujian Kuis</span>
                </p>
                <ul className="list-disc pl-5 space-y-1 text-[11px] leading-relaxed text-amber-900">
                  <li>
                    Saat kuis dimulai, layar akan masuk ke <strong>Mode Fokus Kuis</strong> dan navigasi LMS lainnya disembunyikan.
                  </li>
                  <li>
                    Berpindah tab, membuka aplikasi lain, atau keluar dari layar penuh dicatat sebagai <strong>pelanggaran</strong>. Maksimal <strong>3 pelanggaran</strong> — pada pelanggaran ke-3, kuis otomatis dihentikan dan dinilai dari jawaban tersimpan.
                  </li>
                  <li>
                    Waktu pengerjaan terus berjalan di server dan tidak dapat dijeda. Keluar dari kuis akan mengakhiri sesi secara permanen tanpa opsi melanjutkan kembali.
                  </li>
                  <li>
                    Jawaban Anda disimpan otomatis ke server setiap kali ada perubahan.
                  </li>
                </ul>
              </div>
            )}

            {submitErrorBanner && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                {submitErrorBanner}
              </div>
            )}

            <div className="mt-8 border-t border-slate-100 pt-6">
              {quiz.isStaffView ? (
                <div className="space-y-6">
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-center">
                    <p className="text-xs font-bold text-amber-800">
                      Mode Pratinjau Staf ({quiz.currentUserRole?.toUpperCase() || "BACA-SAJA"}) &bull; Baca-Saja
                    </p>
                    <p className="mt-1 text-xs text-amber-600">
                      Anda melihat detail kuis ini dalam mode pratinjau baca-saja. Pengerjaan kuis hanya dapat dilakukan oleh akun Siswa.
                    </p>
                  </div>

                  <button
                    disabled
                    type="button"
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-100 border border-slate-300 px-8 py-3.5 text-xs font-bold text-slate-500 cursor-not-allowed"
                  >
                    Mode Pratinjau — Kuis tidak dapat dikerjakan
                  </button>

                  {/* Staff Questions & Options Inspection */}
                  <div className="mt-8 text-left space-y-4 border-t border-slate-100 pt-6">
                    <div className="flex items-center justify-between">
                      <h3 className="font-[family-name:var(--font-display)] text-base font-extrabold text-slate-900">
                        Pratinjau Soal &amp; Pilihan ({questions.length} Soal)
                      </h3>
                      <span className="text-xs text-slate-500 font-medium">Mode Baca-Saja</span>
                    </div>

                    <div className="space-y-4">
                      {questions.map((q, idx) => (
                        <div
                          key={q.id || idx}
                          className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-[#674ce7]">
                              Soal #{idx + 1}
                            </span>
                            <span className="text-xs bg-[#eee9ff] text-[#674ce7] font-semibold px-2 py-0.5 rounded-md">
                              {q.points} Poin
                            </span>
                          </div>
                          <SanitizedRichText
                            html={q.question}
                            className="text-sm font-semibold text-slate-800"
                          />
                          {q.imageUrl && (
                            <div className="max-h-60 overflow-hidden rounded-lg border border-slate-200 bg-white p-2">
                              <img
                                src={getOptimizedImageUrl(q.imageUrl, { width: 800, crop: "limit" })}
                                alt={`Soal ${idx + 1}`}
                                className="object-contain max-h-56 mx-auto"
                              />
                            </div>
                          )}
                          <div className="grid gap-2 sm:grid-cols-2 pt-1">
                            {q.options.map((opt, optIdx) => {
                              const optionLetters = ["A", "B", "C", "D", "E", "F"];
                              return (
                                <div
                                  key={optIdx}
                                  className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-700"
                                >
                                  <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-slate-100 font-bold text-slate-600 text-[11px]">
                                    {optionLetters[optIdx] || optIdx + 1}
                                  </span>
                                  <span className="font-medium">{opt}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : quiz.isCompleted ? (
                <div className="space-y-4">
                  <div
                    className={`rounded-xl border p-4 text-center ${
                      terminationReason === "violation_limit"
                        ? "border-red-200 bg-red-50/80"
                        : result?.isPendingManual || result?.gradingStatus === "pending_manual"
                          ? "border-amber-200 bg-amber-50/70"
                          : "border-emerald-200 bg-[#f4fbf8]"
                    }`}
                  >
                    <p
                      className={`text-xs font-extrabold uppercase tracking-wider ${
                        terminationReason === "violation_limit"
                          ? "text-red-700"
                          : result?.isPendingManual || result?.gradingStatus === "pending_manual"
                            ? "text-amber-800"
                            : "text-[#00796f]"
                      }`}
                    >
                      {terminationReason === "violation_limit"
                        ? "Status: Dihentikan Otomatis (Batas 3 Pelanggaran Tercapai)"
                        : terminationReason === "explicit_exit"
                          ? "Status: Diakhiri oleh Siswa"
                          : terminationReason === "time_expired"
                            ? "Status: Selesai (Waktu Habis)"
                            : result?.isPendingManual || result?.gradingStatus === "pending_manual"
                              ? "Status: Menunggu Penilaian Guru"
                              : "Status: Sudah Dikerjakan"}
                    </p>
                    {result && (
                      <div className="mt-1.5 space-y-1 text-sm font-bold text-slate-800">
                        {result.isPendingManual || result.gradingStatus === "pending_manual" ? (
                          <p className="text-xs font-semibold text-amber-800">
                            Jawaban Anda telah tersimpan. Nilai akhir akan ditampilkan setelah guru menilai dan menerbitkan hasil.
                          </p>
                        ) : (
                          <p>
                            Skor Akhir:{" "}
                            <span className="text-[#00796f] font-extrabold">
                              {result.score ?? result.normalizedScore ?? 0}
                            </span>{" "}
                            / 100
                            {result.correctCount !== null && result.incorrectCount !== null && (
                              <>
                                {" "}
                                &bull; Benar: {result.correctCount} &bull; Salah:{" "}
                                {result.incorrectCount}
                              </>
                            )}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewMode("result")}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#00796f] px-8 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#00655d] hover:shadow-md cursor-pointer"
                  >
                    <Award className="size-4" />
                    Lihat Hasil Evaluasi Kuis
                  </button>
                </div>
              ) : quiz.isArchivedClass ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-center">
                  <p className="text-xs font-extrabold text-amber-900 uppercase tracking-wider">
                    Kelas Diarsipkan (Read-Only)
                  </p>
                  <p className="mt-1 text-xs font-medium text-amber-800">
                    Kuis ini berada pada kelas yang telah diarsipkan dan tidak dapat dikerjakan lagi.
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleStartQuiz}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#674ce7] px-8 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#563cd6] hover:shadow-md cursor-pointer"
                >
                  <Play className="size-4 fill-white" />
                  Mulai Kerjakan Kuis Sekarang
                </button>
              )}
            </div>
          </div>

          {/* Threaded Comments Section for Quiz */}
          <div className="pt-2">
            <ThreadedComments
              comments={quizComments}
              currentUserId={quiz.currentUserId}
              currentUserRole={quiz.currentUserRole || "siswa"}
              apiEndpoint={`/api/quizzes/${id}/comments`}
              onCommentsUpdated={(updated) => setQuizComments(updated)}
              canComment={!quiz.isStaffView && !quiz.isArchivedClass}
              title="Komentar Kuis"
            />
          </div>
        </div>
      )}

      {/* 2. STAGE: DEDICATED LOCKED QUIZ EXAM INTERFACE */}
      {viewMode === "taking" && !currentQuestion && (
        <div className="mx-auto flex min-h-[420px] max-w-xl flex-col items-center justify-center gap-4 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <AlertCircle className="size-10 text-amber-600" />
          <h2 className="text-lg font-bold text-slate-900">Soal Kuis Tidak Tersedia</h2>
          <p className="text-xs text-slate-600">
            Data soal belum termuat dengan lengkap. Klik muat ulang untuk menyinkronkan sesi kuis Anda tanpa mereset waktu atau jawaban.
          </p>
          <button
            type="button"
            onClick={fetchQuiz}
            className="inline-flex items-center gap-2 rounded-xl bg-[#674ce7] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#563cd6] cursor-pointer"
          >
            <RefreshCw className="size-4" />
            Muat Ulang Sesi Kuis
          </button>
        </div>
      )}

      {viewMode === "taking" && currentQuestion && (
        <div className="mx-auto max-w-5xl space-y-5">
          {/* Exam Focus Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-[#f4edff] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#674ce7]">
                  Mode Ujian Aktif
                </span>
                <span className="text-[11px] font-bold text-slate-500">
                  {quiz.courseClass.name}
                </span>
              </div>
              <h2 className="mt-1 font-[family-name:var(--font-display)] text-lg font-extrabold text-slate-900 truncate">
                {quiz.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Autosave Status Indicator */}
              <div
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-bold ${
                  saveStatus === "error"
                    ? "border-red-200 bg-red-50 text-red-700"
                    : saveStatus === "saving"
                      ? "border-blue-200 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                {saveStatus === "saving" ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : saveStatus === "error" ? (
                  <>
                    <CloudOff className="size-3.5" />
                    <span>Gagal simpan (mencoba ulang)</span>
                  </>
                ) : saveStatus === "saved" ? (
                  <>
                    <CloudCheck className="size-3.5 text-emerald-600" />
                    <span>Tersimpan {lastSavedLabel ? `(${lastSavedLabel})` : ""}</span>
                  </>
                ) : (
                  <>
                    <Save className="size-3.5 text-slate-400" />
                    <span>Autosave Aktif</span>
                  </>
                )}
              </div>

              {/* Violation Counter Badge */}
              <div
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold ${
                  violationCount >= 2
                    ? "border-red-300 bg-red-100 text-red-800"
                    : violationCount === 1
                      ? "border-amber-300 bg-amber-100 text-amber-800"
                      : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
                title="Batas maksimal 3 pelanggaran sebelum kuis dihentikan otomatis"
              >
                <ShieldAlert className="size-3.5" />
                <span>
                  Pelanggaran: {violationCount}/{maxViolations}
                </span>
              </div>

              {/* Fullscreen helper button (optional, if supported and not currently fullscreen) */}
              {!isFullscreen && (
                <button
                  type="button"
                  onClick={handleEnterFullscreen}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                  title="Masuk mode layar penuh"
                >
                  <Maximize2 className="size-3.5" />
                  <span className="hidden sm:inline">Layar Penuh</span>
                </button>
              )}

              {/* Authoritative Countdown Timer */}
              <div
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-extrabold shadow-xs transition ${
                  timeLeft < 60
                    ? "animate-pulse bg-red-100 text-red-700 border border-red-200"
                    : "bg-[#eee9ff] text-[#674ce7] border border-[#ded4ff]"
                }`}
              >
                <Clock className="size-4" />
                <span>Sisa Waktu: {formatCountdown(timeLeft)}</span>
              </div>

              {/* Explicit Exit Quiz Button */}
              <button
                type="button"
                onClick={() => exitDialogRef.current?.showModal()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
              >
                <LogOut className="size-3.5" />
                <span>Keluar Kuis</span>
              </button>
            </div>
          </div>

          {submitErrorBanner && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700"
            >
              <span>{submitErrorBanner}</span>
              <button
                type="button"
                onClick={() => setSubmitErrorBanner(null)}
                className="font-bold underline"
              >
                Tutup
              </button>
            </div>
          )}

          {/* Question Grid: Left Question, Right Palette */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_260px]">
            {/* Main Question Card */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col justify-between">
              <div>
                {/* Header: Question Number & Progress */}
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <span className="font-[family-name:var(--font-display)] text-sm font-extrabold text-slate-700">
                    Soal No. {currentIndex + 1} dari {totalQuestions}
                  </span>
                  <span className="text-xs font-bold text-[#674ce7] bg-[#f4edff] px-2.5 py-1 rounded-md">
                    {currentQuestion.points} Poin
                  </span>
                </div>

                {/* Question Rich Text */}
                <div className="mt-5">
                  <SanitizedRichText
                    html={currentQuestion.question}
                    className="text-base font-medium leading-relaxed text-slate-900"
                  />

                  {/* Optional Image */}
                  {currentQuestion.imageUrl && (
                    <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50 p-2 max-h-80">
                      <img
                        src={getOptimizedImageUrl(currentQuestion.imageUrl, { width: 960, crop: "limit" })}
                        alt={`Gambar Soal ${currentIndex + 1}`}
                        className="object-contain max-h-72 mx-auto rounded-lg"
                      />
                    </div>
                  )}
                </div>

                {/* Options List or Essay Input */}
                {currentQuestion.type === "essay" ? (
                  <div className="mt-6 space-y-2">
                    <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">
                      Jawaban Essay / Uraian Anda
                    </label>
                    <textarea
                      rows={6}
                      value={String(answers[currentQuestion.id] ?? "")}
                      onChange={(e) => handleEssayChange(currentQuestion.id, e.target.value)}
                      placeholder="Tuliskan jawaban uraian Anda secara lengkap di sini..."
                      className="w-full rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800 placeholder-slate-400 focus:border-[#674ce7] focus:outline-none"
                    />
                  </div>
                ) : (
                  <div className="mt-6 space-y-3">
                    {currentQuestion.options.map((option, optIdx) => {
                      const isSelected = answers[currentQuestion.id] === optIdx;
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => handleSelectOption(currentQuestion.id, optIdx)}
                          className={`flex w-full text-left cursor-pointer items-center gap-3.5 rounded-xl border p-4 transition ${
                            isSelected
                              ? "border-[#674ce7] bg-[#fbf8ff] shadow-xs"
                              : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                          }`}
                        >
                          <span
                            className={`grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold uppercase transition ${
                              isSelected
                                ? "bg-[#674ce7] text-white"
                                : "border border-slate-200 bg-slate-50 text-slate-600"
                            }`}
                          >
                            {String.fromCharCode(65 + optIdx)}
                          </span>
                          <span
                            className={`text-sm font-medium ${
                              isSelected ? "font-bold text-slate-900" : "text-slate-700"
                            }`}
                          >
                            {option}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Navigation Controls */}
              <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((c) => c - 1)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="size-4" />
                  Sebelumnya
                </button>

                {currentIndex < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIndex((c) => c + 1)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#674ce7] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#563cd6] cursor-pointer"
                  >
                    Selanjutnya
                    <ChevronRight className="size-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => submitDialogRef.current?.showModal()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#00796f] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#00655d] cursor-pointer"
                  >
                    <CheckCircle2 className="size-4" />
                    Kumpulkan Kuis
                  </button>
                )}
              </div>
            </div>

            {/* Right Sidebar: Question Palette & Quick Submit */}
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="font-[family-name:var(--font-display)] text-xs font-extrabold uppercase tracking-wide text-slate-600">
                  Navigasi Soal
                </h3>
                <p className="mt-1 text-[11px] text-slate-400">
                  Terjawab: {answeredCount} dari {totalQuestions}
                </p>

                <div className="mt-4 grid grid-cols-4 gap-2">
                  {questions.map((q, idx) => {
                    const ansVal = answers[q.id];
                    const isAnswered =
                      ansVal !== undefined &&
                      ansVal !== null &&
                      !(typeof ansVal === "string" && ansVal.trim() === "");
                    const isCurrent = idx === currentIndex;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setCurrentIndex(idx)}
                        className={`grid size-10 place-items-center rounded-xl text-xs font-extrabold transition cursor-pointer ${
                          isCurrent
                            ? "border-2 border-[#674ce7] bg-[#f4edff] text-[#674ce7]"
                            : isAnswered
                              ? "bg-[#674ce7] text-white"
                              : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-6 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => submitDialogRef.current?.showModal()}
                    className="w-full rounded-xl bg-[#674ce7] py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#563cd6] cursor-pointer"
                  >
                    Kumpulkan Kuis
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Native <dialog>: Submit Confirmation Modal */}
          <dialog
            ref={submitDialogRef}
            aria-labelledby="submit-confirm-title"
            className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl text-center"
          >
            <HelpCircle className="mx-auto size-12 text-[#674ce7]" />
            <h1
              id="submit-confirm-title"
              className="mt-3 font-[family-name:var(--font-display)] text-lg font-extrabold text-slate-900"
            >
              Konfirmasi Pengumpulan
            </h1>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              Anda telah menjawab <strong>{answeredCount}</strong> dari{" "}
              <strong>{totalQuestions}</strong> soal.
              {answeredCount < totalQuestions && (
                <span className="block mt-1 text-amber-600 font-bold">
                  Peringatan: Masih ada {totalQuestions - answeredCount} soal yang belum dijawab!
                </span>
              )}
              Apakah Anda yakin ingin menyelesaikan dan mengumpulkan kuis ini?
            </p>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                autoFocus
                onClick={() => submitDialogRef.current?.close()}
                disabled={submitting}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Lanjutkan Mengerjakan
              </button>
              <button
                type="button"
                onClick={() => handleSubmitQuiz("normal_submit")}
                disabled={submitting}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#674ce7] py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#563cd6] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="size-3.5" />
                )}
                Ya, Kumpulkan
              </button>
            </div>
          </dialog>

          {/* Native <dialog>: Explicit Exit Confirmation Modal */}
          <dialog
            ref={exitDialogRef}
            aria-labelledby="exit-confirm-title"
            className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-2xl text-center"
          >
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-rose-100 text-rose-600">
              <LogOut className="size-6" />
            </div>
            <h1
              id="exit-confirm-title"
              className="mt-3 font-[family-name:var(--font-display)] text-lg font-extrabold text-slate-900"
            >
              Keluar &amp; Akhiri Kuis Secara Permanen?
            </h1>
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 text-left text-xs text-rose-900 space-y-1.5 leading-relaxed">
              <p className="font-bold">Perhatian Penting:</p>
              <p>
                Jika Anda keluar sekarang, sesi kuis ini akan{" "}
                <strong>diakhiri secara permanen</strong> dan sisa waktu akan diatur menjadi{" "}
                <strong>00:00</strong>. Anda <strong>tidak dapat</strong> membuka kembali atau
                melanjutkan pengerjaan ini.
              </p>
              <p>
                Seluruh jawaban yang sudah tersimpan ({answeredCount} dari {totalQuestions} soal)
                akan langsung dikumpulkan dan dinilai.
              </p>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                autoFocus
                onClick={() => exitDialogRef.current?.close()}
                disabled={exiting}
                className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal, Lanjutkan Kuis
              </button>
              <button
                type="button"
                onClick={handleConfirmExplicitExit}
                disabled={exiting}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {exiting ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <LogOut className="size-3.5" />
                )}
                Ya, Akhiri Kuis
              </button>
            </div>
          </dialog>

          {/* Native <dialog>: Violation Warning Modal (1st & 2nd Violation) */}
          <dialog
            ref={warningDialogRef}
            aria-labelledby="violation-warning-title"
            onClose={() => setWarningModalInfo(null)}
            className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-amber-300 bg-white p-6 shadow-2xl text-center"
          >
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-amber-100 text-amber-600">
              <AlertTriangle className="size-6" />
            </div>
            <h1
              id="violation-warning-title"
              className="mt-3 font-[family-name:var(--font-display)] text-lg font-extrabold text-slate-900"
            >
              {warningModalInfo && warningModalInfo.count >= 2
                ? `Peringatan Terakhir (${warningModalInfo.count}/${warningModalInfo.max})`
                : `Peringatan Pelanggaran (${warningModalInfo?.count ?? 1}/${warningModalInfo?.max ?? 3})`}
            </h1>
            <p className="mt-2 text-xs text-slate-700 leading-relaxed">
              {warningModalInfo?.reasonText}
            </p>
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
              {warningModalInfo && warningModalInfo.count >= 2
                ? "Satu pelanggaran lagi (ke-3) akan langsung menghentikan kuis secara otomatis dan menilai jawaban yang tersimpan! Waktu ujian tetap berjalan."
                : "Mohon tetap berada di halaman kuis. Pelanggaran ke-3 akan menghentikan kuis secara otomatis. Waktu ujian tetap berjalan."}
            </div>
            <div className="mt-5">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  warningDialogRef.current?.close();
                  setWarningModalInfo(null);
                  if (!document.fullscreenElement) {
                    void handleEnterFullscreen();
                  }
                }}
                className="w-full rounded-xl bg-amber-600 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-amber-700 cursor-pointer"
              >
                Saya Mengerti, Lanjutkan Kuis
              </button>
            </div>
          </dialog>
        </div>
      )}

      {/* 3. STAGE: QUIZ RESULT */}
      {viewMode === "result" && result && (
        <div className="mx-auto max-w-2xl space-y-6">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-8 shadow-sm text-center">
            <div
              className={`mx-auto grid size-16 place-items-center rounded-2xl shadow-sm ${
                terminationReason === "violation_limit"
                  ? "bg-red-100 text-red-600"
                  : terminationReason === "explicit_exit"
                    ? "bg-amber-100 text-amber-700"
                    : "bg-[#d4f8ec] text-[#00796f]"
              }`}
            >
              {terminationReason === "violation_limit" ? (
                <ShieldAlert className="size-8" />
              ) : (
                <CheckCircle2 className="size-8" />
              )}
            </div>

            <h1 className="mt-4 font-[family-name:var(--font-display)] text-2xl font-extrabold text-slate-900 sm:text-3xl">
              {terminationReason === "violation_limit"
                ? "Kuis Dihentikan Otomatis"
                : terminationReason === "explicit_exit"
                  ? "Kuis Diakhiri Permanen"
                  : terminationReason === "time_expired"
                    ? "Waktu Kuis Berakhir"
                    : "Kuis Selesai!"}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Evaluasi hasil pengerjaan kuis Anda untuk <strong>{quiz.title}</strong>
            </p>

            {/* Termination Explanation Banners */}
            {terminationReason === "violation_limit" && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800 leading-relaxed">
                Kuis ini telah dihentikan secara otomatis karena Anda mencapai batas maksimal{" "}
                <strong>{result.maxViolations || 3} kali pelanggaran</strong> (berpindah tab,
                meninggalkan jendela ujian, atau keluar dari layar penuh). Sisa waktu telah
                diatur ke 00:00, sesi dikunci secara permanen, dan skor dihitung dari jawaban
                yang berhasil tersimpan di server.
              </div>
            )}

            {terminationReason === "explicit_exit" && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-900 leading-relaxed">
                Anda telah memilih untuk keluar dan mengakhiri kuis ini secara permanen. Sisa
                waktu telah diatur ke 00:00 dan skor dihitung dari jawaban yang berhasil
                tersimpan di server.
              </div>
            )}

            {terminationReason === "time_expired" && (
              <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs font-semibold text-blue-900 leading-relaxed">
                Waktu pengerjaan kuis telah habis. Seluruh jawaban yang berhasil tersimpan telah
                dikumpulkan dan dinilai secara otomatis.
              </div>
            )}

            {/* Score Metrics Grid */}
            {result.isPendingManual || result.gradingStatus === "pending_manual" ? (
              <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center space-y-2">
                <Clock className="mx-auto size-8 text-amber-600" />
                <p className="text-sm font-extrabold uppercase tracking-wider text-amber-800">
                  Menunggu Penilaian Guru
                </p>
                <p className="text-xs font-medium text-amber-800 leading-relaxed max-w-md mx-auto">
                  Jawaban kuis Anda telah tersimpan dengan aman. Kuis ini memiliki soal essay yang sedang diperiksa oleh guru. Nilai akhir akan ditampilkan setelah guru menerbitkan hasil penilaian.
                </p>
              </div>
            ) : (
              <>
                <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {/* Benar */}
                  <div className="rounded-xl border border-emerald-100 bg-[#f4fbf8] p-5 text-center">
                    <CheckCircle2 className="mx-auto size-6 text-[#00796f]" />
                    <p className="mt-2 text-[10px] font-extrabold uppercase tracking-wide text-[#00796f]">
                      Benar
                    </p>
                    <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-black text-[#00796f]">
                      {result.correctCount !== null ? `${result.correctCount} Soal` : "-"}
                    </p>
                  </div>

                  {/* Salah */}
                  <div className="rounded-xl border border-red-100 bg-red-50/60 p-5 text-center">
                    <XCircle className="mx-auto size-6 text-red-500" />
                    <p className="mt-2 text-[10px] font-extrabold uppercase tracking-wide text-red-600">
                      Salah
                    </p>
                    <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-black text-red-600">
                      {result.incorrectCount !== null ? `${result.incorrectCount} Soal` : "-"}
                    </p>
                  </div>

                  {/* Skor Akhir */}
                  <div className="rounded-xl border border-[#d9cfee] bg-[#fbf8ff] p-5 text-center">
                    <Award className="mx-auto size-6 text-[#674ce7]" />
                    <p className="mt-2 text-[10px] font-extrabold uppercase tracking-wide text-[#674ce7]">
                      Skor Akhir
                    </p>
                    <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-black text-[#674ce7]">
                      {result.score ?? result.normalizedScore ?? 0} / 100
                    </p>
                  </div>
                </div>

                {result.feedback && (
                  <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/60 p-4 text-left text-xs text-blue-900">
                    <p className="font-bold uppercase tracking-wider text-[10px] text-blue-700 mb-1">
                      Catatan / Feedback Guru
                    </p>
                    <p className="whitespace-pre-line leading-relaxed">{result.feedback}</p>
                  </div>
                )}
              </>
            )}

            {/* Action Buttons */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3 border-t border-slate-100 pt-6">
              <button
                type="button"
                onClick={() => setViewMode("intro")}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 hover:text-[#674ce7] cursor-pointer"
              >
                <Info className="size-4" />
                Lihat Detail Kuis
              </button>
              <Link
                href="/siswa/assignments"
                className="inline-flex items-center gap-2 rounded-xl bg-[#674ce7] px-6 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#563cd6]"
              >
                <ArrowLeft className="size-4" />
                Kembali ke Daftar Tugas
              </Link>
              <Link
                href={`/siswa/courses/${quiz.courseClass._id}`}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 hover:text-[#674ce7]"
              >
                <BookOpen className="size-4" />
                Lihat Kelas Mata Pelajaran
              </Link>
            </div>
          </div>

          {/* Threaded Comments Section for Quiz */}
          <div className="pt-2">
            <ThreadedComments
              comments={quizComments}
              currentUserId={quiz.currentUserId}
              currentUserRole={quiz.currentUserRole || "siswa"}
              apiEndpoint={`/api/quizzes/${id}/comments`}
              onCommentsUpdated={(updated) => setQuizComments(updated)}
              canComment={!quiz.isStaffView && !quiz.isArchivedClass}
              title="Komentar Kuis"
            />
          </div>
        </div>
      )}
    </div>
  );
}
