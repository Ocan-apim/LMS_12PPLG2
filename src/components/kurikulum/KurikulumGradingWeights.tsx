"use client";

import { useEffect, useState } from "react";
import {
  Sliders,
  CheckCircle2,
  AlertCircle,
  Save,
  ChevronRight,
  Info,
} from "lucide-react";
import { Button, Spinner } from "@/components/ui";

export function KurikulumGradingWeights() {
  const [quizWeight, setQuizWeight] = useState<string>("70");
  const [assignmentWeight, setAssignmentWeight] = useState<string>("30");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/kurikulum/grading-weights");
        const json = await res.json();
        if (cancelled) return;
        if (res.ok && json.success && json.data) {
          setQuizWeight(String(json.data.quizWeight ?? 70));
          setAssignmentWeight(String(json.data.assignmentWeight ?? 30));
          setUpdatedAt(json.data.updatedAt || null);
        }
      } catch {
        if (!cancelled) setError("Gagal memuat pengaturan bobot nilai.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const parsedQuiz = Number(quizWeight);
  const parsedAssignment = Number(assignmentWeight);
  const isValidNumbers =
    quizWeight.trim() !== "" &&
    assignmentWeight.trim() !== "" &&
    Number.isFinite(parsedQuiz) &&
    Number.isFinite(parsedAssignment) &&
    parsedQuiz >= 0 &&
    parsedAssignment >= 0 &&
    parsedQuiz <= 100 &&
    parsedAssignment <= 100;

  const totalWeight =
    isValidNumbers ? Math.round((parsedQuiz + parsedAssignment) * 100) / 100 : NaN;
  const isTotalExact100 = isValidNumbers && Math.round((parsedQuiz + parsedAssignment) * 100) === 10000;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!isValidNumbers) {
      setError("Masukkan persentase angka yang valid (0–100, tidak boleh negatif).");
      return;
    }
    if (!isTotalExact100) {
      setError(`Total bobot nilai harus tepat 100% (saat ini: ${totalWeight}%).`);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/kurikulum/grading-weights", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quizWeight: parsedQuiz,
          assignmentWeight: parsedAssignment,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Gagal menyimpan pengaturan bobot nilai.");
      } else {
        setQuizWeight(String(json.data.quizWeight));
        setAssignmentWeight(String(json.data.assignmentWeight));
        setUpdatedAt(json.data.updatedAt || new Date().toISOString());
        setSuccessMsg("Pengaturan bobot nilai berhasil disimpan dan aktif untuk seluruh guru.");
      }
    } catch {
      setError("Terjadi kesalahan sistem saat menyimpan bobot nilai.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          <span>Portal Kurikulum</span>
          <ChevronRight className="size-3 text-slate-400" />
          <span className="text-blue-600 font-bold">Pengaturan Bobot Nilai</span>
        </div>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Pengaturan Bobot Nilai
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Atur persentase komponen penilaian akhir (Kuis/Ujian dan Tugas) yang digunakan oleh seluruh guru pada fitur Generate Nilai.
        </p>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-xs">
          <Spinner size="md" />
          <p className="mt-2 text-xs text-slate-400">Memuat pengaturan bobot nilai...</p>
        </div>
      ) : (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-6"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="grid size-9 place-items-center rounded-xl bg-blue-50 text-blue-600">
                <Sliders className="size-4.5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Komposisi Bobot Nilai Akhir
                </h2>
                <p className="text-xs text-slate-500">
                  Total seluruh komponen wajib tepat 100%
                </p>
              </div>
            </div>
            {updatedAt && (
              <span className="text-[11px] text-slate-400">
                Diperbarui:{" "}
                {new Date(updatedAt).toLocaleDateString("id-ID", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </span>
            )}
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
              <AlertCircle className="size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2">
              <label
                htmlFor="weight-quiz"
                className="block text-xs font-bold text-slate-800"
              >
                Kuis / Ujian (%)
              </label>
              <input
                id="weight-quiz"
                type="number"
                min={0}
                max={100}
                step="any"
                value={quizWeight}
                onChange={(e) => {
                  setQuizWeight(e.target.value);
                  setError(null);
                  setSuccessMsg(null);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
              <p className="text-[11px] text-slate-500">
                Bobot nilai rata-rata dari seluruh kuis/ujian yang telah dipublikasikan dan dinilai.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2">
              <label
                htmlFor="weight-assignment"
                className="block text-xs font-bold text-slate-800"
              >
                Tugas (%)
              </label>
              <input
                id="weight-assignment"
                type="number"
                min={0}
                max={100}
                step="any"
                value={assignmentWeight}
                onChange={(e) => {
                  setAssignmentWeight(e.target.value);
                  setError(null);
                  setSuccessMsg(null);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
              <p className="text-[11px] text-slate-500">
                Bobot nilai rata-rata dari seluruh tugas kelas yang telah dinilai.
              </p>
            </div>
          </div>

          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-bold ${
              isTotalExact100
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                : "border-rose-200 bg-rose-50/70 text-rose-800"
            }`}
          >
            <span>Total Bobot Penilaian</span>
            <span>{Number.isFinite(totalWeight) ? `${totalWeight}%` : "Tidak Valid"}</span>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 text-xs text-blue-900">
            <Info className="size-4 shrink-0 text-blue-600 mt-0.5" />
            <p>
              Perubahan bobot akan berlaku untuk perhitungan <strong>Generate Nilai</strong> berikutnya. Riwayat nilai akhir yang sudah digenerate sebelumnya tetap menyimpan snapshot bobot yang digunakan saat itu.
            </p>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <Button
              type="submit"
              disabled={saving || !isTotalExact100}
              className="bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-50"
              leftIcon={<Save className="size-4" />}
            >
              {saving ? "Menyimpan..." : "Simpan Pengaturan Bobot"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
