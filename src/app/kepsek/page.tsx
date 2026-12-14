"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { DashboardHero, MetricCard, Spinner } from "@/components/ui";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";

interface KepsekDashboardData {
  period: { academicYear: string; semester: "Ganjil" | "Genap" };
  academicYears: Array<{ name: string; semester?: "Ganjil" | "Genap" }>;
  gradeSource: "rapor" | "final_grade" | "none";
  stats: {
    activeTeachers: number;
    activeStudents: number;
    activeClasses: number;
    overallAverage: number | null;
    gradedRecordCount: number;
  };
  gradePerformanceByLevel: Array<{
    grade: string;
    label: string;
    averageScore: number | null;
    recordCount: number;
  }>;
}

export default function KepsekDashboardPage() {
  const [data, setData] = useState<KepsekDashboardData | null>(null);
  const [academicYear, setAcademicYear] = useState("");
  const [semester, setSemester] = useState<"Ganjil" | "Genap">("Genap");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = useCallback(
    async (ay?: string, sem?: "Ganjil" | "Genap") => {
      try {
        setLoading(true);
        setError(null);
        const params = new URLSearchParams();
        if (ay) params.set("academicYear", ay);
        if (sem) params.set("semester", sem);
        const q = params.toString() ? `?${params.toString()}` : "";
        const res = await fetch(`/api/kepsek/dashboard${q}`);
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Gagal memuat data dashboard.");
        }
        setData(json.data);
        if (json.data?.period) {
          setAcademicYear(json.data.period.academicYear);
          setSemester(
            json.data.period.semester === "Ganjil" ? "Ganjil" : "Genap"
          );
        }
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : "Gagal memuat data dashboard."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/kepsek/dashboard");
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Gagal memuat data dashboard.");
        }
        setData(json.data);
        if (json.data?.period) {
          setAcademicYear(json.data.period.academicYear);
          setSemester(
            json.data.period.semester === "Ganjil" ? "Ganjil" : "Genap"
          );
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Gagal memuat data dashboard."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const ayList = Array.from(
    new Set([
      ...(data?.academicYears || []).map((a) => a.name.split("-")[0].trim()),
      ...(academicYear ? [academicYear] : []),
    ])
  );

  return (
    <div className="space-y-6">
      <DashboardHero
        title="Halo, Kepala Sekolah."
        subtitle="Pantau kinerja akademik dan aktivitas sekolah secara menyeluruh."
        meta="Dashboard Kepsek"
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
              Tahun Ajaran
            </label>
            <select
              value={academicYear}
              onChange={(e) => {
                const nextAy = e.target.value;
                setAcademicYear(nextAy);
                fetchDashboard(nextAy, semester);
              }}
              className="mt-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-semibold"
            >
              {ayList.map((ay) => (
                <option key={ay} value={ay}>
                  {ay}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
              Semester
            </label>
            <select
              value={semester}
              onChange={(e) => {
                const nextSem =
                  e.target.value === "Ganjil" ? "Ganjil" : "Genap";
                setSemester(nextSem);
                fetchDashboard(academicYear, nextSem);
              }}
              className="mt-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-semibold"
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </div>
        </div>
        {data && (
          <p className="text-xs text-[var(--muted)]">
            {data.gradeSource === "rapor"
              ? `Sumber nilai: Rapor Terimpor (${data.stats.gradedRecordCount} catatan)`
              : data.gradeSource === "final_grade"
                ? `Sumber nilai: Nilai Akhir Kelas (${data.stats.gradedRecordCount} catatan)`
                : "Belum ada nilai akhir tercatat pada periode ini"}
          </p>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
          <Spinner size="lg" />
        </div>
      ) : data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Guru Aktif"
              value={String(data.stats.activeTeachers)}
              tone="blue"
            />
            <MetricCard
              label="Siswa Aktif"
              value={String(data.stats.activeStudents)}
              tone="purple"
            />
            <MetricCard
              label="Kelas"
              value={String(data.stats.activeClasses)}
              tone="orange"
            />
            <MetricCard
              label="Rata-rata Nilai"
              value={
                data.stats.overallAverage !== null
                  ? String(data.stats.overallAverage)
                  : "-"
              }
              tone="green"
            />
          </div>

          <Card className="rounded-lg">
            <CardHeader
              title="Performa Akademik"
              description={`Ringkasan nilai rata-rata per tingkat (${data.period.academicYear} - ${data.period.semester})`}
            />
            <CardBody>
              <div className="grid gap-4 sm:grid-cols-3">
                {data.gradePerformanceByLevel.map((item) => (
                  <div
                    key={item.grade}
                    className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-4 text-center"
                  >
                    <p className="text-sm text-[var(--muted)]">{item.label}</p>
                    <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-bold text-[var(--primary)]">
                      {item.averageScore !== null ? item.averageScore : "-"}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--muted)]">
                      {item.recordCount > 0
                        ? `${item.recordCount} catatan nilai`
                        : "Belum ada data nilai"}
                    </p>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
        </>
      ) : null}
    </div>
  );
}
