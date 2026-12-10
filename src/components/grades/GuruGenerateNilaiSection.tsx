"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import {
  Calculator,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { Spinner } from "@/components/ui";

interface AssignedClassOption {
  _id: string;
  name: string;
  code: string;
  subjectId?: { _id: string; name: string; code: string } | null;
  classRombelId?: { _id: string; name: string; grade: string } | null;
}

interface WeightsInfo {
  quizWeight: number;
  assignmentWeight: number;
}

interface ReadinessInfo {
  quizComplete: boolean;
  assignmentComplete: boolean;
  canGenerate: boolean;
  publishedQuizCount: number;
  publishedAssignmentCount: number;
  blockMessage: string | null;
}

interface FinalGradeRow {
  studentId: string;
  studentName: string;
  identifier: string;
  quizAverage: number;
  assignmentAverage: number;
  finalGrade: number;
  gradeLetter: string;
  classification: string;
  quizWeight?: number;
  assignmentWeight?: number;
  hasIncompleteSubmissions?: boolean;
  incompleteNote?: string;
  generatedAt?: string;
}

export function GuruGenerateNilaiSection() {
  const [classes, setClasses] = useState<AssignedClassOption[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>("all");
  const [selectedClassId, setSelectedClassId] = useState<string>("");

  const [weights, setWeights] = useState<WeightsInfo>({
    quizWeight: 70,
    assignmentWeight: 30,
  });
  const [readiness, setReadiness] = useState<ReadinessInfo | null>(null);
  const [results, setResults] = useState<FinalGradeRow[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [appliedWeights, setAppliedWeights] = useState<WeightsInfo | null>(null);

  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingClass, setLoadingClass] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/guru/final-grades");
        const json = await res.json();
        if (cancelled) return;
        if (res.ok && json.success && json.data) {
          const loadedClasses: AssignedClassOption[] = json.data.classes || [];
          setClasses(loadedClasses);
          if (json.data.weights) setWeights(json.data.weights);
          if (loadedClasses.length > 0) {
            setSelectedClassId(loadedClasses[0]._id);
          }
        }
      } catch {
        if (!cancelled) setErrorMsg("Gagal memuat daftar kelas untuk Generate Nilai.");
      } finally {
        if (!cancelled) setLoadingInit(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const subjectOptions = useMemo(() => {
    const map = new Map<string, { _id: string; name: string; code: string }>();
    for (const c of classes) {
      if (c.subjectId?._id) {
        map.set(c.subjectId._id, c.subjectId);
      }
    }
    return Array.from(map.values());
  }, [classes]);

  const filteredClasses = useMemo(() => {
    if (selectedSubjectId === "all") return classes;
    return classes.filter((c) => c.subjectId?._id === selectedSubjectId);
  }, [classes, selectedSubjectId]);

  const loadClassReadiness = useCallback(async (classId: string) => {
    if (!classId) {
      setReadiness(null);
      setResults([]);
      return;
    }
    setLoadingClass(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/guru/final-grades?courseClassId=${encodeURIComponent(classId)}`
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.message || "Gagal memuat kesiapan nilai kelas.");
        setReadiness(null);
        setResults([]);
      } else {
        if (json.data.weights) setWeights(json.data.weights);
        setReadiness(json.data.readiness || null);
        const saved: FinalGradeRow[] = json.data.savedGrades || [];
        setResults(saved);
        if (saved.length > 0) {
          setGeneratedAt(saved[0].generatedAt || null);
          setAppliedWeights({
            quizWeight: saved[0].quizWeight ?? json.data.weights?.quizWeight ?? 70,
            assignmentWeight:
              saved[0].assignmentWeight ?? json.data.weights?.assignmentWeight ?? 30,
          });
        } else {
          setGeneratedAt(null);
          setAppliedWeights(null);
        }
      }
    } catch {
      setErrorMsg("Terjadi kesalahan saat memeriksa komponen penilaian kelas.");
    } finally {
      setLoadingClass(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedClassId) return;
    let cancelled = false;
    (async () => {
      if (!cancelled) {
        await loadClassReadiness(selectedClassId);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedClassId, loadClassReadiness]);

  async function handleGenerateGrades() {
    if (!selectedClassId || !readiness?.canGenerate || generating) return;
    setGenerating(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch("/api/guru/final-grades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseClassId: selectedClassId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.message || "Gagal melakukan Generate Nilai.");
        if (json.data?.readiness) setReadiness(json.data.readiness);
      } else {
        setResults(json.data.results || []);
        setAppliedWeights(json.data.weights || weights);
        setGeneratedAt(json.data.generatedAt || new Date().toISOString());
        setSuccessMsg(json.message || "Generate Nilai berhasil.");
      }
    } catch {
      setErrorMsg("Terjadi kesalahan sistem saat Generate Nilai.");
    } finally {
      setGenerating(false);
    }
  }

  if (loadingInit) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs text-center">
        <Spinner size="sm" />
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-xl bg-blue-50 text-blue-600">
            <Calculator className="size-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Generate Nilai Akhir
            </h2>
            <p className="text-xs text-slate-500">
              Hitung nilai akhir siswa berdasarkan bobot aktif Kurikulum (Kuis/Ujian{" "}
              <strong>{weights.quizWeight}%</strong> &bull; Tugas{" "}
              <strong>{weights.assignmentWeight}%</strong>).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => selectedClassId && loadClassReadiness(selectedClassId)}
          disabled={loadingClass || !selectedClassId}
          className="inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
        >
          <RefreshCw
            className={`size-3.5 ${loadingClass ? "animate-spin text-blue-600" : "text-slate-500"}`}
          />
          <span>Cek Ulang Komponen</span>
        </button>
      </div>

      {/* Subject & Class Selectors */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          {subjectOptions.length > 0 && (
            <div>
              <label
                htmlFor="gen-subject-select"
                className="block text-[10px] font-bold uppercase text-slate-400 mb-1"
              >
                Mata Pelajaran
              </label>
              <select
                id="gen-subject-select"
                value={selectedSubjectId}
                onChange={(e) => {
                  const nextSub = e.target.value;
                  setSelectedSubjectId(nextSub);
                  const nextList =
                    nextSub === "all"
                      ? classes
                      : classes.filter((c) => c.subjectId?._id === nextSub);
                  setSelectedClassId(nextList[0]?._id || "");
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-hidden"
              >
                <option value="all">Semua Mata Pelajaran</option>
                {subjectOptions.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="gen-class-select"
              className="block text-[10px] font-bold uppercase text-slate-400 mb-1"
            >
              Kelas Mapel
            </label>
            <select
              id="gen-class-select"
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-hidden min-w-[220px]"
            >
              {filteredClasses.length === 0 ? (
                <option value="">Tidak ada kelas</option>
              ) : (
                filteredClasses.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                    {c.classRombelId?.name ? ` (${c.classRombelId.name})` : ""}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={handleGenerateGrades}
          disabled={!readiness?.canGenerate || generating || loadingClass}
          className="inline-flex h-9.5 items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white shadow-xs hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed transition"
        >
          <Calculator className="size-3.5" />
          <span>{generating ? "Menghitung..." : "Generate Nilai"}</span>
        </button>
      </div>

      {/* Component Readiness Badges */}
      {readiness && !loadingClass && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold ${
                readiness.quizComplete
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {readiness.quizComplete ? (
                <CheckCircle2 className="size-3.5" />
              ) : (
                <AlertCircle className="size-3.5" />
              )}
              Kuis/Ujian ({weights.quizWeight}%):{" "}
              {readiness.quizComplete ? "Lengkap" : "Belum Lengkap"}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold ${
                readiness.assignmentComplete
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {readiness.assignmentComplete ? (
                <CheckCircle2 className="size-3.5" />
              ) : (
                <AlertCircle className="size-3.5" />
              )}
              Tugas ({weights.assignmentWeight}%):{" "}
              {readiness.assignmentComplete ? "Lengkap" : "Belum Lengkap"}
            </span>
          </div>

          {!readiness.canGenerate && readiness.blockMessage && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <AlertTriangle className="size-4 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <p className="font-bold">{readiness.blockMessage}</p>
                <p className="mt-1 text-[11px] text-amber-800">
                  {!readiness.quizComplete &&
                    "• Kuis/Ujian belum memiliki kuis terpublikasi yang sudah dinilai. "}
                  {!readiness.assignmentComplete &&
                    "• Tugas belum memiliki tugas yang sudah dinilai."}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          <AlertCircle className="size-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Generated Results Table */}
      {results.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800">
              Hasil Nilai Akhir ({results.length} Siswa)
            </span>
            {appliedWeights && (
              <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 border border-blue-100">
                Dihitung dari Bobot: Kuis/Ujian {appliedWeights.quizWeight}% + Tugas{" "}
                {appliedWeights.assignmentWeight}%
                {generatedAt
                  ? ` • ${new Date(generatedAt).toLocaleString("id-ID")}`
                  : ""}
              </span>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Nama Siswa</th>
                  <th className="py-3 px-3">NIS / NISN</th>
                  <th className="py-3 px-3 text-center">Rata-rata Kuis</th>
                  <th className="py-3 px-3 text-center">Rata-rata Tugas</th>
                  <th className="py-3 px-3 text-center">Nilai Akhir</th>
                  <th className="py-3 px-4 text-center">Klasifikasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((row) => (
                  <tr key={row.studentId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {row.studentName}
                      </div>
                      {row.hasIncompleteSubmissions && row.incompleteNote && (
                        <div className="text-[10px] text-amber-700 mt-0.5">
                          Catatan: {row.incompleteNote}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-600">
                      {row.identifier}
                    </td>
                    <td className="py-3 px-3 text-center font-semibold text-slate-800">
                      {row.quizAverage}
                    </td>
                    <td className="py-3 px-3 text-center font-semibold text-slate-800">
                      {row.assignmentAverage}
                    </td>
                    <td className="py-3 px-3 text-center font-extrabold text-blue-700">
                      {row.finalGrade}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                          row.gradeLetter === "A"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : row.gradeLetter === "B"
                            ? "bg-blue-50 text-blue-700 border-blue-200"
                            : row.gradeLetter === "C"
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        {row.gradeLetter} ({row.classification})
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
