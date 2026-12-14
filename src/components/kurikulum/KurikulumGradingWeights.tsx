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

  // Rapor 3-component weight configuration per academic year & semester
  const [raporAy, setRaporAy] = useState<string>("2024/2025");
  const [raporSem, setRaporSem] = useState<"Ganjil" | "Genap">("Genap");
  const [tugasWeight, setTugasWeight] = useState<string>("40");
  const [kuisWeight, setKuisWeight] = useState<string>("20");
  const [ujianWeight, setUjianWeight] = useState<string>("40");
  const [raporConfigured, setRaporConfigured] = useState<boolean>(false);
  const [raporUpdatedAt, setRaporUpdatedAt] = useState<string | null>(null);
  const [ayOptions, setAyOptions] = useState<
    Array<{ name: string; semester?: "Ganjil" | "Genap"; isActive?: boolean }>
  >([]);
  const [configuredPeriods, setConfiguredPeriods] = useState<
    Array<{
      academicYear: string;
      semester: "Ganjil" | "Genap";
      tugasWeight: number;
      kuisWeight: number;
      ujianWeight: number;
      updatedAt?: string;
    }>
  >([]);
  const [savingRapor, setSavingRapor] = useState(false);
  const [raporError, setRaporError] = useState<string | null>(null);
  const [raporSuccess, setRaporSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [res, raporRes] = await Promise.all([
          fetch("/api/kurikulum/grading-weights"),
          fetch("/api/kurikulum/rapor-weights"),
        ]);
        const json = await res.json();
        const raporJson = await raporRes.json();
        if (cancelled) return;
        if (res.ok && json.success && json.data) {
          setQuizWeight(String(json.data.quizWeight ?? 70));
          setAssignmentWeight(String(json.data.assignmentWeight ?? 30));
          setUpdatedAt(json.data.updatedAt || null);
        }
        if (raporRes.ok && raporJson.success && raporJson.data) {
          const w = raporJson.data.weights;
          if (w) {
            setRaporAy(w.academicYear || "2024/2025");
            setRaporSem(w.semester === "Ganjil" ? "Ganjil" : "Genap");
            setTugasWeight(String(w.tugasWeight ?? 40));
            setKuisWeight(String(w.kuisWeight ?? 20));
            setUjianWeight(String(w.ujianWeight ?? 40));
            setRaporConfigured(Boolean(w.isConfigured));
            setRaporUpdatedAt(w.configuredAt || null);
          }
          if (Array.isArray(raporJson.data.academicYears)) {
            setAyOptions(raporJson.data.academicYears);
          }
          if (Array.isArray(raporJson.data.configuredPeriods)) {
            setConfiguredPeriods(raporJson.data.configuredPeriods);
          }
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

  const parsedTugas = Number(tugasWeight);
  const parsedKuis = Number(kuisWeight);
  const parsedUjian = Number(ujianWeight);
  const isValidRaporNumbers =
    tugasWeight.trim() !== "" &&
    kuisWeight.trim() !== "" &&
    ujianWeight.trim() !== "" &&
    Number.isFinite(parsedTugas) &&
    Number.isFinite(parsedKuis) &&
    Number.isFinite(parsedUjian) &&
    parsedTugas >= 0 &&
    parsedKuis >= 0 &&
    parsedUjian >= 0 &&
    parsedTugas <= 100 &&
    parsedKuis <= 100 &&
    parsedUjian <= 100;

  const totalRaporWeight = isValidRaporNumbers
    ? Math.round((parsedTugas + parsedKuis + parsedUjian) * 100) / 100
    : NaN;
  const isRaporTotal100 =
    isValidRaporNumbers &&
    Math.round((parsedTugas + parsedKuis + parsedUjian) * 100) === 10000;

  async function loadRaporPeriod(ay: string, sem: "Ganjil" | "Genap") {
    setRaporError(null);
    setRaporSuccess(null);
    try {
      const res = await fetch(
        `/api/kurikulum/rapor-weights?academicYear=${encodeURIComponent(ay)}&semester=${encodeURIComponent(sem)}`
      );
      const json = await res.json();
      if (res.ok && json.success && json.data?.weights) {
        const w = json.data.weights;
        setTugasWeight(String(w.tugasWeight ?? 40));
        setKuisWeight(String(w.kuisWeight ?? 20));
        setUjianWeight(String(w.ujianWeight ?? 40));
        setRaporConfigured(Boolean(w.isConfigured));
        setRaporUpdatedAt(w.configuredAt || null);
      }
    } catch {
      setRaporError("Gagal memuat bobot Rapor untuk periode ini.");
    }
  }

  async function handleSaveRapor(e: React.FormEvent) {
    e.preventDefault();
    setRaporError(null);
    setRaporSuccess(null);

    if (!isValidRaporNumbers) {
      setRaporError("Masukkan persentase angka yang valid (0–100, tidak boleh negatif).");
      return;
    }
    if (!isRaporTotal100) {
      setRaporError(`Total bobot Rapor harus tepat 100% (saat ini: ${totalRaporWeight}%).`);
      return;
    }

    setSavingRapor(true);
    try {
      const res = await fetch("/api/kurikulum/rapor-weights", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academicYear: raporAy,
          semester: raporSem,
          tugasWeight: parsedTugas,
          kuisWeight: parsedKuis,
          ujianWeight: parsedUjian,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setRaporError(json.message || "Gagal menyimpan bobot Rapor.");
      } else {
        setRaporConfigured(true);
        setRaporUpdatedAt(json.data?.updatedAt || new Date().toISOString());
        setRaporSuccess(json.message || "Bobot Rapor berhasil disimpan.");
        const refresh = await fetch(
          `/api/kurikulum/rapor-weights?academicYear=${encodeURIComponent(raporAy)}&semester=${encodeURIComponent(raporSem)}`
        );
        const refreshJson = await refresh.json();
        if (refreshJson.success && Array.isArray(refreshJson.data?.configuredPeriods)) {
          setConfiguredPeriods(refreshJson.data.configuredPeriods);
        }
      }
    } catch {
      setRaporError("Terjadi kesalahan sistem saat menyimpan bobot Rapor.");
    } finally {
      setSavingRapor(false);
    }
  }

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

      {!loading && (
        <form
          onSubmit={handleSaveRapor}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="grid size-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                <Sliders className="size-4.5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Komposisi Bobot Nilai Rapor (Excel Workflow)
                </h2>
                <p className="text-xs text-slate-500">
                  Digunakan saat Wali Kelas mengimpor nilai Excel dari Guru per Tahun Ajaran &amp; Semester
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                raporConfigured
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              {raporConfigured ? "Terkonfigurasi" : "Menggunakan Default"}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tahun Ajaran
              </label>
              {ayOptions.length > 0 ? (
                <select
                  value={raporAy}
                  onChange={(e) => {
                    const nextAy = e.target.value;
                    setRaporAy(nextAy);
                    loadRaporPeriod(nextAy, raporSem);
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:outline-hidden"
                >
                  {Array.from(new Set(ayOptions.map((a) => a.name.split("-")[0].trim()))).map(
                    (ayName) => (
                      <option key={ayName} value={ayName}>
                        {ayName}
                      </option>
                    )
                  )}
                  {!ayOptions.some((a) => a.name.split("-")[0].trim() === raporAy) && (
                    <option value={raporAy}>{raporAy}</option>
                  )}
                </select>
              ) : (
                <input
                  type="text"
                  value={raporAy}
                  onChange={(e) => setRaporAy(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Semester
              </label>
              <select
                value={raporSem}
                onChange={(e) => {
                  const nextSem = e.target.value === "Ganjil" ? "Ganjil" : "Genap";
                  setRaporSem(nextSem);
                  loadRaporPeriod(raporAy, nextSem);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:outline-hidden"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>
          </div>

          {raporError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
              <AlertCircle className="size-4 shrink-0" />
              <span>{raporError}</span>
            </div>
          )}

          {raporSuccess && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>{raporSuccess}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2">
              <label htmlFor="rapor-tugas" className="block text-xs font-bold text-slate-800">
                Tugas (%)
              </label>
              <input
                id="rapor-tugas"
                type="number"
                min={0}
                max={100}
                step="any"
                value={tugasWeight}
                onChange={(e) => {
                  setTugasWeight(e.target.value);
                  setRaporError(null);
                  setRaporSuccess(null);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2">
              <label htmlFor="rapor-kuis" className="block text-xs font-bold text-slate-800">
                Kuis (%)
              </label>
              <input
                id="rapor-kuis"
                type="number"
                min={0}
                max={100}
                step="any"
                value={kuisWeight}
                onChange={(e) => {
                  setKuisWeight(e.target.value);
                  setRaporError(null);
                  setRaporSuccess(null);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2">
              <label htmlFor="rapor-ujian" className="block text-xs font-bold text-slate-800">
                Ujian (%)
              </label>
              <input
                id="rapor-ujian"
                type="number"
                min={0}
                max={100}
                step="any"
                value={ujianWeight}
                onChange={(e) => {
                  setUjianWeight(e.target.value);
                  setRaporError(null);
                  setRaporSuccess(null);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
            </div>
          </div>

          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-bold ${
              isRaporTotal100
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                : "border-rose-200 bg-rose-50/70 text-rose-800"
            }`}
          >
            <span>Total Bobot Rapor ({raporAy} - {raporSem})</span>
            <span>{Number.isFinite(totalRaporWeight) ? `${totalRaporWeight}%` : "Tidak Valid"}</span>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 text-xs text-blue-900">
            <Info className="size-4 shrink-0 text-blue-600 mt-0.5" />
            <p>
              Nilai Rapor hanya dapat difinalisasi jika seluruh komponen yang memiliki bobot &gt; 0% telah memiliki nilai lengkap (nilai kosong tidak dihitung sebagai 0). Catatan Rapor historis yang sudah diimpor Wali Kelas tetap menyimpan snapshot bobot saat impor dilakukan.
            </p>
          </div>

          {raporUpdatedAt && (
            <p className="text-[11px] text-slate-400">
              Terakhir diperbarui:{" "}
              {new Date(raporUpdatedAt).toLocaleDateString("id-ID", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </p>
          )}

          {configuredPeriods.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 border-b border-slate-200">
                Periode Terkonfigurasi
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {configuredPeriods.map((cp) => (
                  <div
                    key={`${cp.academicYear}_${cp.semester}`}
                    className="flex items-center justify-between px-4 py-2.5"
                  >
                    <span className="font-semibold text-slate-800">
                      {cp.academicYear} ({cp.semester})
                    </span>
                    <span className="text-slate-600">
                      Tugas {cp.tugasWeight}% • Kuis {cp.kuisWeight}% • Ujian {cp.ujianWeight}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <Button
              type="submit"
              disabled={savingRapor || !isRaporTotal100}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
              leftIcon={<Save className="size-4" />}
            >
              {savingRapor ? "Menyimpan..." : "Simpan Bobot Rapor"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
