"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  Lock,
  ChevronRight,
  BookOpen,
} from "lucide-react";

interface EligibleRombelOption {
  _id: string;
  name: string;
  grade: string;
  studentCount?: number;
  departmentId?: {
    _id: string;
    name: string;
    code: string;
  } | null;
  generatedClassroomName: string;
  alreadyCreated?: boolean;
  existingCourseClassId?: string | null;
}

interface AssignedSubjectOption {
  _id: string;
  name: string;
  code: string;
  category: "Umum" | "Kejuruan";
  departmentId?: {
    _id: string;
    name: string;
    code: string;
  } | null;
  eligibleRombels: EligibleRombelOption[];
}

export default function CreateNewClassPage() {
  const router = useRouter();
  const [subjectId, setSubjectId] = useState("");
  const [classRombelId, setClassRombelId] = useState("");
  const [description, setDescription] = useState("");
  const [password, setPassword] = useState("");

  const [assignedSubjects, setAssignedSubjects] = useState<AssignedSubjectOption[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdClass, setCreatedClass] = useState<{
    _id: string;
    name: string;
    code?: string;
    password?: string;
    subjectId?: { _id: string; name: string; code: string; category?: string };
    classRombelId?: { _id: string; name: string };
  } | null>(null);

  useEffect(() => {
    async function loadTeachingOptions() {
      setLoadingOptions(true);
      try {
        const res = await fetch("/api/guru/classes/options");
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.data?.subjects)) {
            const subs: AssignedSubjectOption[] = json.data.subjects;
            setAssignedSubjects(subs);
            if (subs.length === 1) {
              setSubjectId(subs[0]._id);
            }
          }
        }
      } catch {
        // silent fallback
      } finally {
        setLoadingOptions(false);
      }
    }
    loadTeachingOptions();
  }, []);

  const selectedSubject = useMemo(
    () => assignedSubjects.find((s) => s._id === subjectId) || null,
    [assignedSubjects, subjectId]
  );

  const eligibleRombels = useMemo(
    () => selectedSubject?.eligibleRombels || [],
    [selectedSubject]
  );

  const selectedRombel = useMemo(
    () => eligibleRombels.find((r) => r._id === classRombelId) || null,
    [eligibleRombels, classRombelId]
  );

  // Automatically generated classroom name from the selected rombel (PART 2 Section 3)
  const generatedClassroomName = selectedRombel ? selectedRombel.name : "";

  function handleSubjectChange(nextSubjectId: string) {
    setSubjectId(nextSubjectId);
    // Refresh/reset selected rombel whenever the teacher changes the subject (PART 2 Section 2)
    setClassRombelId("");
    if (error) setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!subjectId) {
      setError("Mata Pelajaran wajib dipilih terlebih dahulu.");
      return;
    }

    if (!classRombelId || !selectedRombel) {
      setError("Rombel Tujuan wajib dipilih (tepat 1 rombel).");
      return;
    }

    if (selectedRombel.alreadyCreated) {
      setError(
        `Kelas Mapel untuk mata pelajaran "${selectedSubject?.name}" pada Rombel "${selectedRombel.name}" sudah dibuat.`
      );
      return;
    }

    if (!password.trim()) {
      setError("Password Undangan wajib diisi.");
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      const res = await fetch("/api/guru/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId,
          classRombelId,
          assignedRombelIds: [classRombelId],
          name: generatedClassroomName,
          description: description.trim(),
          password: password.trim(),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Gagal membuat kelas baru.");
      }

      setCreatedClass(json.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setSubmitting(false);
    }
  }

  if (createdClass) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <div className="rounded-2xl border border-emerald-200 bg-white p-8 shadow-sm text-center space-y-5">
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="size-9" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">
              Kelas Berhasil Dibuat!
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Kelas Mapel{" "}
              <strong>
                {createdClass.subjectId?.name
                  ? `${createdClass.subjectId.name} — ${createdClass.name}`
                  : createdClass.name}
              </strong>{" "}
              telah terhubung secara permanen ke Rombel{" "}
              <strong>{createdClass.classRombelId?.name || createdClass.name}</strong>.
              Seluruh siswa aktif pada rombel tersebut otomatis mendapatkan
              akses, dan kode undangan di bawah tetap tersedia.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                  Mata Pelajaran
                </p>
                <p className="mt-0.5 text-sm font-extrabold text-slate-900">
                  {createdClass.subjectId?.name || selectedSubject?.name || "-"}
                </p>
              </div>
              <BookOpen className="size-4 text-indigo-600 shrink-0" />
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-blue-600">
                  Rombel &amp; Nama Kelas (Permanen)
                </p>
                <p className="mt-0.5 text-sm font-extrabold text-slate-900">
                  {createdClass.classRombelId?.name || createdClass.name}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-1 text-[11px] font-bold text-blue-800">
                <Lock className="size-3" />
                Terkunci
              </span>
            </div>
          </div>

          {createdClass.code && (
            <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-5 text-left">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Kode Undangan Kelas
                </p>
                <p className="mt-1 font-mono text-2xl font-black tracking-widest text-[#0066FF]">
                  {createdClass.code}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Password Undangan
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-slate-800">
                  {createdClass.password}
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => router.push(`/guru/classes/${createdClass._id}`)}
              className="rounded-xl bg-[#0066FF] px-6 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#0052cc] transition cursor-pointer"
            >
              Masuk ke Workspace Kelas
            </button>
            <Link
              href="/guru/classes"
              className="rounded-xl border border-slate-200 px-5 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 transition"
            >
              Kembali ke Daftar Kelas
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-16">
      {/* Breadcrumb matching Screenshot 1 */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-2 text-xs font-semibold text-slate-400 px-1"
      >
        <Link
          href="/guru/classes"
          className="hover:text-slate-600 transition"
        >
          Dashboard
        </Link>
        <ChevronRight className="size-3.5 text-slate-300" />
        <span className="font-bold text-[#1355FF]">Tambah Kelas Baru</span>
      </nav>

      {/* Main Blue-to-Purple Gradient Container matching Screenshot 1 */}
      <div className="rounded-[24px] bg-gradient-to-b from-[#1356ff] via-[#2842f5] to-[#3f2be8] px-5 py-10 sm:px-10 sm:py-14 shadow-xl text-white">
        <div className="mx-auto max-w-[540px] space-y-7">
          {/* Header */}
          <div className="text-center space-y-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Buat Kelas Mapel
            </h1>
            <p className="mx-auto max-w-md text-xs sm:text-sm text-white/85 leading-relaxed">
              Pilih mata pelajaran dan rombel tujuan yang telah ditugaskan Admin.
              Nama kelas dibuat otomatis mengikuti rombel terpilih.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2.5 rounded-xl border border-rose-300/40 bg-rose-500/20 px-4 py-3 text-xs font-semibold text-white backdrop-blur-xs"
            >
              <AlertCircle className="size-4 shrink-0 text-amber-300" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {/* 1. Pilih Mata Pelajaran (Only subjects assigned to this teacher) */}
            <div>
              <label
                htmlFor="class-subject"
                className="mb-2 block text-xs sm:text-sm font-bold text-white"
              >
                Pilih Mata Pelajaran{" "}
                <span className="text-amber-400" aria-hidden="true">
                  *
                </span>
              </label>
              <select
                id="class-subject"
                name="subjectId"
                value={subjectId}
                onChange={(e) => handleSubjectChange(e.target.value)}
                required
                aria-invalid={Boolean(error && !subjectId)}
                className="w-full rounded-xl bg-white px-4 py-3.5 text-sm font-bold text-slate-900 shadow-xs focus:outline-none focus:ring-2 focus:ring-white/70"
              >
                <option value="">
                  {loadingOptions
                    ? "Memuat mata pelajaran..."
                    : assignedSubjects.length === 0
                    ? "-- Belum Ada Mata Pelajaran Ditugaskan --"
                    : "-- Pilih Mata Pelajaran --"}
                </option>
                {assignedSubjects.map((sub) => (
                  <option key={sub._id} value={sub._id}>
                    {sub.name} ({sub.code}) —{" "}
                    {sub.category === "Kejuruan"
                      ? `Kejuruan ${sub.departmentId?.code || ""}`
                      : "Umum"}
                  </option>
                ))}
              </select>
              {!loadingOptions && assignedSubjects.length === 0 && (
                <p className="mt-1.5 text-[11px] text-amber-200 font-semibold">
                  Belum ada mata pelajaran yang ditugaskan oleh Admin ke akun Guru
                  Anda. Hubungi Admin untuk penugasan mata pelajaran dan rombel.
                </p>
              )}
            </div>

            {/* 2. Pilih Rombel Tujuan (Mandatory, dependent on selectedSubject & teacher) */}
            <div className="rounded-2xl border border-white/20 bg-white/10 p-5 space-y-2.5 backdrop-blur-xs">
              <label
                htmlFor="class-rombel"
                className="block text-xs font-extrabold uppercase tracking-wider text-white"
              >
                Pilih Rombel Tujuan (1 Rombel){" "}
                <span className="text-amber-400" aria-hidden="true">
                  *
                </span>
              </label>
              <select
                id="class-rombel"
                name="classRombelId"
                value={classRombelId}
                onChange={(e) => {
                  setClassRombelId(e.target.value);
                  if (error) setError(null);
                }}
                required
                disabled={!subjectId || eligibleRombels.length === 0}
                aria-invalid={Boolean(error && !classRombelId)}
                aria-describedby="rombel-help"
                className="w-full rounded-xl bg-white px-4 py-3 text-sm font-bold text-slate-900 shadow-xs focus:outline-none focus:ring-2 focus:ring-white/70 disabled:bg-white/70 disabled:text-slate-500"
              >
                <option value="">
                  {loadingOptions
                    ? "Memuat daftar rombel..."
                    : !subjectId
                    ? "-- Pilih Mata Pelajaran Terlebih Dahulu --"
                    : eligibleRombels.length === 0
                    ? "-- Tidak Ada Rombel Ditugaskan untuk Mapel Ini --"
                    : "-- Pilih Satu Rombel --"}
                </option>
                {eligibleRombels.map((r) => (
                  <option
                    key={r._id}
                    value={r._id}
                    disabled={Boolean(r.alreadyCreated)}
                  >
                    {r.name} (Tingkat {r.grade} • {r.studentCount ?? 0} Siswa)
                    {r.alreadyCreated ? " — Sudah Dibuat" : ""}
                  </option>
                ))}
              </select>

              {subjectId && !loadingOptions && eligibleRombels.length === 0 && (
                <div
                  role="status"
                  className="rounded-xl border border-amber-300/40 bg-amber-500/20 px-3.5 py-2.5 text-xs font-semibold text-amber-100"
                >
                  Belum ada Rombel yang ditugaskan oleh Admin untuk mata pelajaran{" "}
                  <strong>{selectedSubject?.name}</strong> pada akun Anda.
                </div>
              )}

              <p
                id="rombel-help"
                className="text-[11px] text-white/80 leading-relaxed"
              >
                Hanya Rombel yang telah ditugaskan Admin untuk pasangan guru dan
                mata pelajaran terpilih yang ditampilkan. Seluruh siswa aktif pada
                rombel terpilih otomatis mendapatkan akses di menu{" "}
                <strong className="text-white">Mata Pelajaran</strong>.
              </p>
            </div>

            {/* 3. Nama Kelas Mapel (Automatically generated from selected rombel, read-only) */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="class-name"
                  className="block text-xs sm:text-sm font-bold text-white"
                >
                  Nama Kelas Mapel (Otomatis dari Rombel)
                </label>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-white/90">
                  <Lock className="size-3" />
                  Otomatis
                </span>
              </div>
              <input
                id="class-name"
                name="name"
                type="text"
                value={generatedClassroomName}
                readOnly
                placeholder="Pilih Rombel untuk menghasilkan nama kelas (Contoh: X DKV 1)"
                className="w-full rounded-xl border border-white/30 bg-white/90 px-4 py-3.5 text-sm font-extrabold text-slate-900 placeholder:font-normal placeholder:text-slate-400 shadow-xs cursor-not-allowed focus:outline-none"
              />
              <p className="mt-1.5 text-[11px] text-white/75">
                Nama kelas dihasilkan secara otomatis dari Rombel terpilih
                {selectedSubject ? ` untuk mata pelajaran ${selectedSubject.name}` : ""}.
              </p>
            </div>

            {/* 4. Deskripsi Kelas (Opsional) */}
            <div>
              <label
                htmlFor="class-description"
                className="mb-2 block text-xs sm:text-sm font-bold text-white"
              >
                Deskripsi Kelas (Opsional)
              </label>
              <input
                id="class-description"
                name="description"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Deskripsi singkat mengenai mata pelajaran ini..."
                className="w-full rounded-xl border border-white/25 bg-white/15 px-4 py-3 text-sm text-white placeholder:text-white/65 backdrop-blur-xs focus:border-white/60 focus:bg-white/20 focus:outline-none"
              />
            </div>

            {/* 5. Password Undangan */}
            <div>
              <label
                htmlFor="class-password"
                className="mb-2 block text-xs sm:text-sm font-bold text-white"
              >
                Password Undangan{" "}
                <span className="text-amber-400" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="class-password"
                name="password"
                type="text"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Masukkan password undangan kelas..."
                required
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={Boolean(error && !password.trim())}
                aria-describedby="password-help"
                className="w-full rounded-xl bg-white px-4 py-3.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 shadow-xs focus:outline-none focus:ring-2 focus:ring-white/70"
              />
              <p
                id="password-help"
                className="mt-1.5 text-[11px] text-white/75"
              >
                Kode undangan dibuat otomatis oleh sistem dan digunakan bersama
                password ini.
              </p>
            </div>

            {/* Submit Button matching Screenshot 1 */}
            <div className="pt-3 flex justify-center">
              <button
                type="submit"
                disabled={
                  submitting ||
                  !subjectId ||
                  !classRombelId ||
                  Boolean(selectedRombel?.alreadyCreated)
                }
                className="inline-flex min-w-[170px] items-center justify-center gap-2 rounded-xl bg-white px-8 py-3 text-sm font-bold text-[#1355FF] shadow-md hover:bg-blue-50 transition disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>＋ Buat Kelas</span>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
