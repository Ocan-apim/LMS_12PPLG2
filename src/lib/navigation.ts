import type { Role } from "@/types";

export type NavIcon =
  | "dashboard"
  | "users"
  | "classes"
  | "students"
  | "departments"
  | "materials"
  | "assignments"
  | "subjects"
  | "academic"
  | "syllabus"
  | "reports"
  | "overview"
  | "teachers"
  | "courses"
  | "grades"
  | "quiz"
  | "import"
  | "settings"
  | "schedule"
  | "curriculum"
  | "support";

export type NavItem = {
  href: string;
  label: string;
  icon: NavIcon;
  children?: NavItem[];
};

export const ROLE_NAV: Record<Role, NavItem[]> = {
  admin: [
    { href: "/admin", label: "Dashboard", icon: "dashboard" },
    {
      href: "/admin/accounts",
      label: "Manajemen Akun",
      icon: "users",
      children: [
        { href: "/admin/users", label: "Manajemen Pengguna", icon: "users" },
        { href: "/admin/students", label: "Manajemen Siswa", icon: "students" },
        { href: "/admin/teachers", label: "Manajemen Guru", icon: "teachers" },
        { href: "/admin/curriculum", label: "Manajemen Admin", icon: "syllabus" },
      ],
    },
    { href: "/admin/departments", label: "Manajemen Jurusan", icon: "departments" },
    { href: "/admin/classes", label: "Manajemen Kelas", icon: "classes" },
    { href: "/admin/subjects", label: "Mata Pelajaran", icon: "subjects" },
    { href: "/admin/teacher-assignments", label: "Penugasan Mapel", icon: "academic" },
    { href: "/admin/teacher-assignments-2", label: "Penugasan Mapel 2", icon: "academic" },
    { href: "/admin/academic-years", label: "Tahun Ajaran", icon: "schedule" },
    {
      href: "/admin/academic-years/preparation",
      label: "Persiapan Tahun Ajaran",
      icon: "curriculum",
    },
    { href: "/admin/support", label: "Bantuan Siswa", icon: "support" },
    { href: "/admin/profile", label: "Profil", icon: "users" },
  ],
  guru: [
    { href: "/guru", label: "Dashboard", icon: "dashboard" },
    { href: "/guru/classes", label: "Kelas Saya", icon: "classes" },
    { href: "/guru/assignments", label: "Tugas", icon: "assignments" },
    { href: "/guru/grades", label: "Penilaian", icon: "grades" },
    { href: "/guru/profile", label: "Profil", icon: "users" },
  ],
  kurikulum: [
    { href: "/kurikulum", label: "Dashboard", icon: "dashboard" },
    { href: "/kurikulum/teacher-activities", label: "Aktivitas Guru", icon: "overview" },
    { href: "/kurikulum/teachers", label: "Data Guru", icon: "teachers" },
    { href: "/kurikulum/grades/classes", label: "Nilai Kelas", icon: "grades" },
    { href: "/kurikulum/grades/subjects", label: "Nilai Mapel", icon: "academic" },
    { href: "/kurikulum/grading-weights", label: "Pengaturan Bobot Nilai", icon: "settings" },
    { href: "/kurikulum/reports", label: "Laporan", icon: "reports" },
    { href: "/kurikulum/files", label: "Berkas Akademik", icon: "materials" },
    { href: "/kurikulum/profile", label: "Profil", icon: "users" },
  ],
  kepsek: [
    { href: "/kepsek", label: "Dashboard", icon: "dashboard" },
    { href: "/kepsek/overview", label: "Ringkasan", icon: "overview" },
    { href: "/kepsek/classes", label: "Kelas", icon: "classes" },
    { href: "/kepsek/teachers", label: "Guru", icon: "teachers" },
    { href: "/kepsek/guru/aktivitas", label: "Aktivitas Guru", icon: "overview" },
    { href: "/kepsek/reports", label: "Laporan", icon: "reports" },
    { href: "/kepsek/files", label: "Berkas Akademik", icon: "materials" },
    { href: "/kepsek/profile", label: "Profil", icon: "users" },
  ],
  siswa: [
    { href: "/siswa", label: "Dashboard", icon: "dashboard" },
    { href: "/siswa/courses", label: "Mata Pelajaran", icon: "courses" },
    { href: "/siswa/schedule", label: "Calendar", icon: "schedule" },
    { href: "/siswa/assignments", label: "Tugas", icon: "assignments" },
    { href: "/siswa/grades", label: "Penilaian", icon: "grades" },
    { href: "/siswa/files", label: "File", icon: "materials" },
    { href: "/siswa/support", label: "Bantuan", icon: "support" },
    { href: "/siswa/profile", label: "Profil", icon: "users" },
  ],
};

export type Workspace = "guru" | "wali-kelas";

export const GURU_HOME = "/guru";
export const WALI_KELAS_HOME = "/wali-kelas";

/**
 * Navigation for the Wali Kelas workspace mode (an existing Guru account working
 * in a separate workspace context — NOT a separate role).
 */
export const WALI_KELAS_NAV: NavItem[] = [
  { href: WALI_KELAS_HOME, label: "Dashboard Wali Kelas", icon: "dashboard" },
  { href: `${WALI_KELAS_HOME}/students`, label: "Data Siswa", icon: "students" },
  { href: `${WALI_KELAS_HOME}/grades`, label: "Nilai Akademik", icon: "grades" },
  { href: `${WALI_KELAS_HOME}/rapor`, label: "Import Nilai Rapor", icon: "import" },
  { href: `${WALI_KELAS_HOME}/class-grades`, label: "Nilai Kelas", icon: "classes" },
  { href: `${WALI_KELAS_HOME}/rankings`, label: "Peringkat Siswa", icon: "overview" },
];

export const LOGIN_ROLES: {
  role: Role;
  title: string;
  description: string;
  accent: "blue" | "purple" | "orange";
}[] = [
  {
    role: "admin",
    title: "Admin",
    description: "Kelola pengguna, kelas, jurusan, dan sistem",
    accent: "blue",
  },
  {
    role: "guru",
    title: "Guru",
    description: "Kelola materi, tugas, dan siswa",
    accent: "purple",
  },
  {
    role: "kurikulum",
    title: "Kurikulum",
    description: "Atur mapel, silabus, dan laporan",
    accent: "orange",
  },
  {
    role: "kepsek",
    title: "Kepala Sekolah",
    description: "Pantau kinerja dan laporan sekolah",
    accent: "blue",
  },
  {
    role: "siswa",
    title: "Siswa",
    description: "Akses kelas, tugas, dan quiz",
    accent: "purple",
  },
];
