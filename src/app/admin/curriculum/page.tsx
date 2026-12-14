"use client";

import { useEffect, useState } from "react";
import {
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Edit2,
  Trash2,
  X,
  AlertCircle,
  ShieldCheck,
} from "lucide-react";
import { Button, Spinner } from "@/components/ui";
import type { AdminManagementRole } from "@/lib/account-management-guards";

interface ManagementAccount {
  _id: string;
  name: string;
  email: string;
  role: AdminManagementRole;
  loginUsername?: string;
  isActivated?: boolean;
  mustChangePassword?: boolean;
  accountStatus?: "Aktif" | "Belum Diaktivasi" | "Non-Aktif";
  nip?: string;
  phone?: string;
  tahunBergabung?: string;
  joinDate?: string;
  createdAt: string;
  isActive: boolean;
}

const ROLE_LABELS: Record<AdminManagementRole, string> = {
  kurikulum: "Kurikulum",
  kepsek: "Kepsek",
};

export default function AdminManagementPage() {
  const [accounts, setAccounts] = useState<ManagementAccount[]>([]);
  const [counts, setCounts] = useState({
    all: 0,
    kurikulum: 0,
    kepsek: 0,
  });
  const [loading, setLoading] = useState(true);
  const [selectedRole, setSelectedRole] = useState<"all" | AdminManagementRole>(
    "all"
  );
  const [search, setSearch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("all");

  // Modal Create / Edit
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] =
    useState<ManagementAccount | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    role: "kurikulum" as AdminManagementRole,
    loginUsername: "",
    password: "password123",
    nip: "",
    phone: "",
    tahunBergabung: new Date().getFullYear().toString(),
    isActive: true,
    requireActivation: true,
  });

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<ManagementAccount | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  async function loadData() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedRole !== "all") params.set("role", selectedRole);
      if (search) params.set("search", search);
      if (selectedStatus !== "all") params.set("status", selectedStatus);

      const res = await fetch(
        `/api/admin/management-accounts?${params.toString()}`
      );
      const json = await res.json();
      if (json.success) {
        setAccounts(json.data || []);
        if (json.counts) setCounts(json.counts);
      }
    } catch (err) {
      console.error("Gagal memuat akun manajemen:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRole, search, selectedStatus]);

  function handleOpenCreate() {
    const defaultRole: AdminManagementRole =
      selectedRole === "kepsek" ? "kepsek" : "kurikulum";
    setEditingAccount(null);
    setFormData({
      name: "",
      email: "",
      role: defaultRole,
      loginUsername: "",
      password: "password123",
      nip: "",
      phone: "",
      tahunBergabung: new Date().getFullYear().toString(),
      isActive: true,
      requireActivation: true,
    });
    setFormError("");
    setIsModalOpen(true);
  }

  function handleOpenEdit(account: ManagementAccount) {
    setEditingAccount(account);
    setFormData({
      name: account.name,
      email: account.email,
      role: account.role,
      loginUsername: account.loginUsername || "",
      password: "",
      nip: account.nip || "",
      phone: account.phone || "",
      tahunBergabung:
        account.tahunBergabung ||
        (account.joinDate
          ? new Date(account.joinDate).getFullYear().toString()
          : "") ||
        (account.createdAt
          ? new Date(account.createdAt).getFullYear().toString()
          : ""),
      isActive: account.isActive,
      requireActivation: true,
    });
    setFormError("");
    setIsModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);

    try {
      if (editingAccount) {
        const payload: Record<string, unknown> = {
          name: formData.name,
          email: formData.email,
          role: formData.role,
          nip: formData.nip,
          phone: formData.phone,
          isActive: formData.isActive,
        };
        if (formData.password.trim()) {
          payload.password = formData.password.trim();
          payload.requireActivation = formData.requireActivation;
        }

        const res = await fetch(
          `/api/admin/management-accounts/${editingAccount._id}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }
        );
        const json = await res.json();
        if (!json.success) {
          setFormError(json.message || "Gagal memperbarui akun");
        } else {
          setIsModalOpen(false);
          loadData();
        }
      } else {
        const res = await fetch("/api/admin/management-accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...formData,
            password: formData.password || "password123",
          }),
        });
        const json = await res.json();
        if (!json.success) {
          setFormError(json.message || "Gagal menambahkan akun");
        } else {
          setIsModalOpen(false);
          loadData();
        }
      }
    } catch {
      setFormError("Terjadi kesalahan sistem");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleStatus(account: ManagementAccount) {
    try {
      const res = await fetch(`/api/admin/management-accounts/${account._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !account.isActive }),
      });
      const json = await res.json();
      if (json.success) {
        loadData();
      } else {
        alert(json.message || "Gagal mengubah status akun");
      }
    } catch {
      alert("Gagal mengubah status akun");
    }
  }

  async function handleDeleteAccount() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/admin/management-accounts/${deleteTarget._id}`,
        {
          method: "DELETE",
        }
      );
      const json = await res.json();
      if (json.success) {
        setDeleteTarget(null);
        loadData();
      } else {
        alert(json.message || "Gagal menghapus akun");
      }
    } catch {
      alert("Terjadi kesalahan sistem saat menghapus akun");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-xs font-semibold text-slate-400">
            Manajemen Akun / <span className="text-blue-600">Manajemen Admin</span>
          </div>
          <h1 className="mt-0.5 text-2xl font-bold text-slate-900">
            Manajemen Admin
          </h1>
          <p className="text-sm text-slate-500">
            Kelola akun pimpinan dan manajemen akademik sekolah (Kurikulum dan
            Kepala Sekolah).
          </p>
        </div>
        <Button
          onClick={handleOpenCreate}
          className="bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-xs"
          leftIcon={<Plus className="size-4" />}
        >
          Tambah Akun
        </Button>
      </div>

      {/* Category Switcher Tabs (Kurikulum & Kepsek only) */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { key: "all" as const, label: "Semua", count: counts.all },
          {
            key: "kurikulum" as const,
            label: "Kurikulum",
            count: counts.kurikulum,
          },
          { key: "kepsek" as const, label: "Kepsek", count: counts.kepsek },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setSelectedRole(tab.key)}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              selectedRole === tab.key
                ? "bg-blue-600 text-white shadow-xs"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                selectedRole === tab.key
                  ? "bg-blue-700 text-white"
                  : "bg-white text-slate-600"
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex size-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="size-6" />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              AKUN AKTIF
            </div>
            <div className="text-2xl font-bold text-slate-800">
              {accounts.filter((s) => s.isActive).length}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex size-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <XCircle className="size-6" />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              NONAKTIF
            </div>
            <div className="text-2xl font-bold text-slate-800">
              {accounts.filter((s) => !s.isActive).length}
            </div>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama, email, username, atau NIP..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-4 text-sm text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-hidden"
          />
        </div>

        <select
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-hidden"
        >
          <option value="all">Semua Status</option>
          <option value="active">Aktif</option>
          <option value="unactivated">Belum Diaktivasi</option>
          <option value="inactive">Nonaktif</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="py-3.5 px-6">Nama &amp; Role</th>
              <th className="py-3.5 px-6">Email Akun</th>
              <th className="py-3.5 px-6">NIP / Identitas</th>
              <th className="py-3.5 px-6">Tahun Bergabung</th>
              <th className="py-3.5 px-6">Status</th>
              <th className="py-3.5 px-6 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {loading ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-slate-400">
                  <Spinner size="md" />
                  <span className="ml-2">Memuat data akun...</span>
                </td>
              </tr>
            ) : accounts.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-slate-500">
                  Belum ada data akun Kurikulum atau Kepsek.
                </td>
              </tr>
            ) : (
              accounts.map((account) => (
                <tr key={account._id} className="hover:bg-slate-50/80 transition">
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex size-9 items-center justify-center rounded-full text-xs font-bold ${
                          account.role === "kepsek"
                            ? "bg-purple-100 text-purple-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {account.name.substring(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {account.name}
                          </span>
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold border ${
                              account.role === "kepsek"
                                ? "bg-purple-50 text-purple-700 border-purple-200"
                                : "bg-amber-50 text-amber-700 border-amber-200"
                            }`}
                          >
                            {ROLE_LABELS[account.role]}
                          </span>
                        </div>
                        {account.role === "kurikulum" && (
                          <div className="mt-0.5 text-[11px] font-mono text-blue-600">
                            Username: {account.loginUsername || "-"}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-4 px-6 font-mono text-xs text-slate-600">
                    {account.email}
                  </td>
                  <td className="py-4 px-6 font-mono text-xs text-slate-600">
                    {account.nip || "-"}
                  </td>
                  <td className="py-4 px-6 text-slate-700 text-xs font-medium">
                    {account.tahunBergabung ||
                      (account.joinDate
                        ? new Date(account.joinDate).getFullYear()
                        : "") ||
                      (account.createdAt
                        ? new Date(account.createdAt).getFullYear()
                        : "-")}
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex flex-col items-start gap-1">
                      {account.isActive ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="size-3" /> Aktif
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 border border-rose-200">
                          <XCircle className="size-3" /> Nonaktif
                        </span>
                      )}
                      {account.role === "kurikulum" &&
                        (account.isActivated === false ||
                        account.mustChangePassword === true ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 border border-amber-200">
                            <AlertCircle className="size-3" /> Belum Diaktivasi
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 border border-blue-200">
                            <CheckCircle2 className="size-3" /> Sudah Diaktivasi
                          </span>
                        ))}
                    </div>
                  </td>
                  <td className="py-4 px-6 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => handleToggleStatus(account)}
                        className={`rounded-lg px-2 py-1 text-xs font-semibold transition ${
                          account.isActive
                            ? "text-slate-500 hover:text-amber-600 hover:bg-amber-50"
                            : "text-emerald-600 hover:bg-emerald-50"
                        }`}
                        title={
                          account.isActive
                            ? "Nonaktifkan Akun"
                            : "Aktifkan Akun"
                        }
                      >
                        {account.isActive ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                      <button
                        onClick={() => handleOpenEdit(account)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 transition"
                        title="Edit Akun"
                      >
                        <Edit2 className="size-4" />
                      </button>
                      <button
                        onClick={() => setDeleteTarget(account)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                        title="Hapus Akun"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-5 text-blue-600" />
                <h3 className="font-bold text-slate-900">
                  {editingAccount ? "Edit Akun Manajemen" : "Tambah Akun Baru"}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 transition"
              >
                <X className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {formError && (
                <div className="flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kategori Akun <span className="text-rose-500">*</span>
                </label>
                <select
                  value={formData.role}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      role: e.target.value as AdminManagementRole,
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                >
                  <option value="kurikulum">Kurikulum</option>
                  <option value="kepsek">Kepsek</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  placeholder="Contoh: Dra. Hj. Siti Aminah, M.Pd"
                  required
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Akun <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) =>
                    setFormData({ ...formData, email: e.target.value })
                  }
                  placeholder={
                    formData.role === "kepsek"
                      ? "Contoh: kepsek@smkcitranegara.sch.id"
                      : "Contoh: kurikulum@smkcitranegara.sch.id"
                  }
                  required
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-hidden"
                />
              </div>

              {formData.role === "kurikulum" && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Username Login {editingAccount ? "" : "Awal (Opsional)"}
                    </label>
                    {editingAccount && (
                      <span className="text-[10px] text-slate-400 font-medium">
                        (Terpisah dari Nama Resmi)
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={formData.loginUsername}
                    disabled={Boolean(editingAccount)}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        loginUsername: e.target.value,
                      })
                    }
                    placeholder="Contoh: kurikulum01 (otomatis dibuat jika kosong)"
                    className={`w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-hidden ${
                      editingAccount
                        ? "bg-slate-100 text-slate-500 cursor-not-allowed"
                        : "text-slate-800 focus:border-blue-500"
                    }`}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Password Akun{" "}
                  {editingAccount && "(Kosongkan jika tidak ingin diubah)"}
                </label>
                <input
                  type="text"
                  value={formData.password}
                  onChange={(e) =>
                    setFormData({ ...formData, password: e.target.value })
                  }
                  placeholder={
                    editingAccount
                      ? "Biarkan kosong untuk password lama"
                      : "password123"
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono text-slate-800 focus:border-blue-500 focus:outline-hidden"
                />
                {editingAccount &&
                  formData.role === "kurikulum" &&
                  formData.password.trim().length > 0 && (
                    <label className="mt-2 flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.requireActivation}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            requireActivation: e.target.checked,
                          })
                        }
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>
                        Wajibkan aktivasi ulang / ganti password saat login
                        berikutnya
                      </span>
                    </label>
                  )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    NIP (Opsional)
                  </label>
                  <input
                    type="text"
                    value={formData.nip}
                    onChange={(e) =>
                      setFormData({ ...formData, nip: e.target.value })
                    }
                    placeholder="19800101..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono text-slate-800 focus:border-blue-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Tahun Bergabung
                    </label>
                    {editingAccount && (
                      <span className="text-[10px] text-slate-400 font-medium">
                        (Tidak dapat diubah)
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    maxLength={4}
                    value={formData.tahunBergabung}
                    disabled={Boolean(editingAccount)}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        tahunBergabung: e.target.value,
                      })
                    }
                    placeholder="2024"
                    className={`w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-hidden ${
                      editingAccount
                        ? "bg-slate-100 text-slate-500 cursor-not-allowed"
                        : "text-slate-800 focus:border-blue-500"
                    }`}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsModalOpen(false)}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="bg-blue-600 text-white hover:bg-blue-700"
                >
                  {submitting ? "Menyimpan..." : "Simpan Akun"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
              <Trash2 className="size-6" />
            </div>
            <h3 className="mt-4 font-bold text-slate-900">
              Hapus Akun {ROLE_LABELS[deleteTarget.role]}?
            </h3>
            <p className="mt-2 text-xs text-slate-500">
              Apakah Anda yakin ingin menghapus akun{" "}
              <strong>{deleteTarget.name}</strong>? Data akademik, tahun ajaran,
              mapel, kelas, dan nilai tetap aman dan tidak akan terhapus.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>
                Batal
              </Button>
              <Button
                onClick={handleDeleteAccount}
                disabled={deleting}
                className="bg-rose-600 hover:bg-rose-700 text-white"
              >
                {deleting ? "Menghapus..." : "Ya, Hapus"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
