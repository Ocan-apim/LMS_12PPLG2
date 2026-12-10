"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  User,
  Briefcase,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui";
import { validateKodeGuru } from "@/lib/kode-guru";

interface ClassOption {
  _id: string;
  name: string;
  grade?: string;
  departmentId?: { _id: string; name: string; code: string } | null;
  homeroomTeacherId?: { _id: string; name: string } | string | null;
}

export default function TambahGuruBaruPage() {
  const router = useRouter();

  const [classesList, setClassesList] = useState<ClassOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  // Form State
  const [name, setName] = useState("");
  const [kodeGuru, setKodeGuru] = useState("");
  const [degree, setDegree] = useState("");
  const [nip, setNip] = useState("");
  const [email, setEmail] = useState("");
  const [loginUsername, setLoginUsername] = useState("");
  const [password, setPassword] = useState("password123");
  const [isHomeroomTeacher, setIsHomeroomTeacher] = useState(false);
  const [homeroomClassId, setHomeroomClassId] = useState("");
  const [joinDate, setJoinDate] = useState(
    new Date().toISOString().split("T")[0]
  );

  useEffect(() => {
    async function loadData() {
      try {
        const classRes = await fetch("/api/admin/classes");
        const classJson = await classRes.json();
        if (classJson.success) setClassesList(classJson.data);
      } catch (err) {
        console.error("Gagal memuat data pendukung:", err);
      }
    }
    loadData();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!name.trim()) {
      setError("Nama lengkap wajib diisi");
      return;
    }
    const kodeCheck = validateKodeGuru(kodeGuru);
    if (!kodeCheck.valid) {
      setError(kodeCheck.error || "Kode Guru tidak valid");
      return;
    }
    if (!email.trim()) {
      setError("Alamat email institusi wajib diisi");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/teachers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          kodeGuru: kodeCheck.value,
          degree: degree.trim() || undefined,
          nip: nip.trim() || undefined,
          email: email.trim().toLowerCase(),
          loginUsername: loginUsername.trim() || undefined,
          password: password.trim() || "guru12345",
          isHomeroomTeacher,
          homeroomClassId:
            isHomeroomTeacher && homeroomClassId ? homeroomClassId : undefined,
          joinDate,
        }),
      });

      const json = await res.json();
      if (!json.success) {
        setError(json.message || "Gagal menambahkan guru");
      } else {
        setSuccess(true);
        setTimeout(() => {
          router.push("/admin/teachers");
        }, 1200);
      }
    } catch {
      setError("Terjadi kesalahan sistem saat menyimpan guru");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
            <Link
              href="/admin/teachers"
              className="hover:text-blue-600 transition flex items-center gap-1"
            >
              <ArrowLeft className="size-3" /> Teacher Management
            </Link>
            <span>/</span>
            <span className="text-blue-600">Tambah Guru Baru</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            Tambah Guru Baru
          </h1>
          <p className="text-sm text-slate-500">
            Lengkapi informasi di bawah ini untuk mendaftarkan tenaga pengajar
            baru ke dalam sistem.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/admin/teachers"
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 shadow-xs"
          >
            Batal
          </Link>
          <Button
            onClick={handleSubmit}
            disabled={submitting}
            className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2 shadow-xs"
          >
            {submitting ? "Menyimpan..." : "Simpan Data"}
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700 border border-rose-200">
          <AlertCircle className="size-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2.5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="size-5 shrink-0" />
          <span>Data guru berhasil disimpan! Mengalihkan...</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left 2 Columns: Informasi Personal */}
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2 font-bold text-slate-900 mb-4 pb-3 border-b border-slate-100">
              <User className="size-4 text-blue-600" />
              <span>Informasi Personal</span>
            </div>

            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Lengkap (Sesuai Ijazah){" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Dra. Rina Sulistiawati"
                    required
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Gelar Akademik
                  </label>
                  <input
                    type="text"
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    placeholder="Contoh: M.Pd., S.T."
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kode Guru (2 Digit){" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={kodeGuru}
                    onChange={(e) => setKodeGuru(e.target.value)}
                    placeholder="Contoh: 04, 88"
                    required
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 font-mono text-sm text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-hidden"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Tepat 2 digit angka (misal: 04, 88).
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nomor Induk Pegawai (NIP)
                  </label>
                  <input
                    type="text"
                    value={nip}
                    onChange={(e) => setNip(e.target.value)}
                    placeholder="Contoh: 19820512 200501 2 003"
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 font-mono text-sm text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Alamat Email Institusi{" "}
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Contoh: rina.s@sekolah.sch.id"
                    required
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Username Login Awal (Opsional)
                  </label>
                  <input
                    type="text"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder="Contoh: rina.sulistiawati"
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 font-mono text-sm text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-hidden"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Otomatis dibuat jika dikosongkan. Dapat diubah guru saat
                    aktivasi pertama.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password Awal Akun
                  </label>
                  <input
                    type="text"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 font-mono focus:border-blue-500 focus:outline-hidden"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Akun baru berstatus Belum Diaktivasi dan wajib ganti
                    password saat login pertama.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-4 text-xs text-blue-900">
            Penugasan mata pelajaran dan rombel guru dikelola melalui menu{" "}
            <strong>Penugasan Mapel</strong> setelah akun guru dibuat.
          </div>
        </div>

        {/* Right 1 Column: Status Kepegawaian */}
        <div className="space-y-6">
          {/* Status Kepegawaian */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 font-bold text-slate-900 pb-3 border-b border-slate-100">
              <Briefcase className="size-4 text-blue-600" />
              <span>Status Kepegawaian</span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal Bergabung
              </label>
              <input
                type="date"
                value={joinDate}
                onChange={(e) => setJoinDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Ditugaskan sebagai Wali Kelas?
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsHomeroomTeacher(true)}
                  className={`rounded-lg py-2 text-xs font-bold transition ${
                    isHomeroomTeacher
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  YA
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsHomeroomTeacher(false);
                    setHomeroomClassId("");
                  }}
                  className={`rounded-lg py-2 text-xs font-bold transition ${
                    !isHomeroomTeacher
                      ? "bg-slate-600 text-white shadow-xs"
                      : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  TIDAK
                </button>
              </div>
            </div>

            {isHomeroomTeacher && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pilih Kelas yang Diampu
                </label>
                {classesList.filter((c) => !c.homeroomTeacherId).length > 0 ? (
                  <select
                    value={homeroomClassId}
                    onChange={(e) => setHomeroomClassId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                  >
                    <option value="">-- Pilih Kelas Rombel --</option>
                    {classesList
                      .filter((c) => !c.homeroomTeacherId)
                      .map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                ) : (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 leading-relaxed">
                    Semua kelas rombel saat ini sudah memiliki wali kelas.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
