"use client";

import { Calendar, GraduationCap, Lock } from "lucide-react";

type PeriodFilterBarProps = {
  rombelName: string;
  grade: string;
  academicYear: string;
  semester: string;
  availableAcademicYears: string[];
  availableSemesters: Array<"Ganjil" | "Genap">;
  onAcademicYearChange: (value: string) => void;
  onSemesterChange: (value: string) => void;
  readOnlyLabel?: string;
  extraControls?: React.ReactNode;
};

export function formatScoreValue(score: number | null | undefined): string {
  if (score === null || score === undefined) return "—";
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

export function getScoreToneClass(score: number | null | undefined): string {
  if (score === null || score === undefined) {
    return "bg-slate-100 text-slate-500 border-slate-200";
  }
  if (score >= 85) {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (score >= 75) {
    return "bg-blue-50 text-blue-700 border-blue-200";
  }
  if (score >= 60) {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  return "bg-rose-50 text-rose-700 border-rose-200";
}

export function PeriodFilterBar({
  rombelName,
  grade,
  academicYear,
  semester,
  availableAcademicYears,
  availableSemesters,
  onAcademicYearChange,
  onSemesterChange,
  readOnlyLabel = "Mode Pantau (Read-Only)",
  extraControls,
}: PeriodFilterBarProps) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
          <GraduationCap className="size-3.5" />
          Rombel {rombelName} (Tingkat {grade})
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
          <Lock className="size-3 text-slate-400" />
          {readOnlyLabel}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <Calendar className="size-3.5 text-slate-400" />
          <select
            aria-label="Filter Tahun Ajaran"
            value={academicYear}
            onChange={(e) => onAcademicYearChange(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="all">Semua Tahun Ajaran</option>
            {availableAcademicYears.map((yr) => (
              <option key={yr} value={yr}>
                TA {yr}
              </option>
            ))}
          </select>
        </div>

        <select
          aria-label="Filter Semester"
          value={semester}
          onChange={(e) => onSemesterChange(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20"
        >
          <option value="all">Semua Semester</option>
          {availableSemesters.map((sem) => (
            <option key={sem} value={sem}>
              Semester {sem}
            </option>
          ))}
        </select>

        {extraControls}
      </div>
    </div>
  );
}
