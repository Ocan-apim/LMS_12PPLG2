"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Award, BookOpen, Trophy } from "lucide-react";
import { Badge, Spinner, WorkspaceHeader } from "@/components/ui";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";

interface SubjectAverageRow {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  averageGrade: number | null;
  studentCount: number;
  rombelCount: number;
  hasSufficientData: boolean;
}

interface TopClassRow {
  rank: number;
  isTied: boolean;
  rombelId: string;
  rombelName: string;
  grade: string;
  departmentName: string;
  averageGrade: number;
  studentCount: number;
}

interface KepsekOverviewData {
  period: { academicYear: string; semester: "Ganjil" | "Genap" };
  academicYears: Array<{ name: string; semester?: "Ganjil" | "Genap" }>;
  gradeSource: "rapor" | "final_grade" | "none";
  subjectAverages: SubjectAverageRow[];
  topClasses: TopClassRow[];
}

export default function KepsekOverviewPage() {
  const [data, setData] = useState<KepsekOverviewData | null>(null);
  const [academicYear, setAcademicYear] = useState("");
  const [semester, setSemester] = useState<"Ganjil" | "Genap">("Genap");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOverview = useCallback(
    async (ay?: string, sem?: "Ganjil" | "Genap") => {
      try {
        setLoading(true);
        setError(null);
        const params = new URLSearchParams();
        if (ay) params.set("academicYear", ay);
        if (sem) params.set("semester", sem);
        const q = params.toString() ? `?${params.toString()}` : "";
        const res = await fetch(`/api/kepsek/overview${q}`);
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Gagal memuat ringkasan akademik.");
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
          err instanceof Error
            ? err.message
            : "Gagal memuat ringkasan akademik."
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
        const res = await fetch("/api/kepsek/overview");
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Gagal memuat ringkasan akademik.");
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
            err instanceof Error
              ? err.message
              : "Gagal memuat ringkasan akademik."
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
      <WorkspaceHeader
        eyebrow="Kepsek"
        title="Ringkasan Akademik Sekolah"
        description="Rekap rata-rata nilai mata pelajaran dan peringkat kelas berdasarkan nilai akhir resmi pada periode akademik terpilih."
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
                fetchOverview(nextAy, semester);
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
                fetchOverview(academicYear, nextSem);
              }}
              className="mt-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-semibold"
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </div>
        </div>
        {data && (
          <span className="text-xs text-[var(--muted)]">
            {data.gradeSource === "rapor"
              ? "Sumber: Catatan Rapor Terimpor"
              : data.gradeSource === "final_grade"
                ? "Sumber: Nilai Akhir Kelas"
                : "Belum ada nilai tercatat pada periode ini"}
          </span>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex min-h-[260px] items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
          <Spinner size="lg" />
        </div>
      ) : data ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Top 5 Kelas */}
          <Card className="rounded-2xl lg:col-span-5">
            <CardHeader
              title="Top 5 Kelas dengan Nilai Rata-Rata Tertinggi"
              description={`Periode ${data.period.academicYear} (${data.period.semester})`}
            />
            <CardBody>
              {data.topClasses.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--muted)]">
                  <Trophy className="mx-auto mb-2 size-8 opacity-40" />
                  <p className="font-semibold">
                    Belum ada kelas dengan data nilai akhir yang valid pada periode ini.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {data.topClasses.map((cls) => (
                    <div
                      key={cls.rombelId}
                      className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-xs font-extrabold text-blue-700">
                          #{cls.rank}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-bold">{cls.rombelName}</p>
                            {cls.isTied && (
                              <Badge variant="orange">Seri</Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-[var(--muted)]">
                            Tingkat {cls.grade} • {cls.departmentName} •{" "}
                            {cls.studentCount} siswa
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-extrabold text-[var(--primary)]">
                          {cls.averageGrade}
                        </p>
                        <p className="text-[10px] text-[var(--muted)]">
                          Rata-rata
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          {/* Rata-rata Setiap Mata Pelajaran */}
          <Card className="rounded-2xl lg:col-span-7">
            <CardHeader
              title="Nilai Rata-Rata Setiap Mata Pelajaran"
              description="Rata-rata tingkat siswa dari seluruh nilai akhir yang valid"
            />
            <CardBody>
              {data.subjectAverages.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--muted)]">
                  <BookOpen className="mx-auto mb-2 size-8 opacity-40" />
                  <p className="font-semibold">
                    Belum ada mata pelajaran aktif.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--border)] text-[11px] font-bold uppercase text-[var(--muted)]">
                      <tr>
                        <th className="py-2.5 pr-3">Mata Pelajaran</th>
                        <th className="px-3 py-2.5">Cakupan Rombel</th>
                        <th className="px-3 py-2.5">Siswa Dinilai</th>
                        <th className="pl-3 py-2.5 text-right">Rata-Rata</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {data.subjectAverages.map((subj) => (
                        <tr key={subj.subjectId}>
                          <td className="py-2.5 pr-3 font-semibold">
                            {subj.subjectName}
                            {subj.subjectCode && (
                              <span className="ml-1.5 text-[11px] font-normal text-[var(--muted)]">
                                ({subj.subjectCode})
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-[var(--muted)]">
                            {subj.hasSufficientData
                              ? `${subj.rombelCount} rombel`
                              : "-"}
                          </td>
                          <td className="px-3 py-2.5 text-[var(--muted)]">
                            {subj.hasSufficientData
                              ? `${subj.studentCount} siswa`
                              : "Data belum tersedia"}
                          </td>
                          <td className="pl-3 py-2.5 text-right font-bold">
                            {subj.averageGrade !== null ? (
                              <span className="inline-flex items-center gap-1 text-[var(--primary)]">
                                <Award className="size-3.5" />
                                {subj.averageGrade}
                              </span>
                            ) : (
                              <span className="text-[var(--muted)]">-</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
