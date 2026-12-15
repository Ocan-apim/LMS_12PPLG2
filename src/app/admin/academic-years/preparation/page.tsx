import { AdminAcademicPreparation } from "@/components/admin/AdminAcademicPreparation";

export const metadata = {
  title: "Persiapan Tahun Ajaran - Admin | Learnix LMS",
  description:
    "Persiapan tahun ajaran baru, kenaikan kelas, kelulusan, penugasan Wali Kelas, dan kontinuitas Guru Mapel",
};

export default function AdminAcademicPreparationPage() {
  return <AdminAcademicPreparation initialTab="ringkasan" />;
}
