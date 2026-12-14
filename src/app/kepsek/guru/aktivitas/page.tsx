import { KurikulumTeacherActivities } from "@/components/kurikulum/KurikulumTeacherActivities";

export const metadata = {
  title: "Aktivitas Guru - Kepsek | Learnix LMS",
  description:
    "Monitor Kinerja Guru berdasarkan catatan aktivitas pembelajaran dan penilaian aktual di Learnix",
};

export default function KepsekTeacherActivitiesPage() {
  return (
    <KurikulumTeacherActivities
      apiEndpoint="/api/kepsek/teacher-activities"
      title="Monitor Kinerja Guru"
      description="Pantau aktivitas pembelajaran aktual guru (tugas, kuis/ujian, materi, pengumuman kelas, dan penilaian) secara read-only."
    />
  );
}
