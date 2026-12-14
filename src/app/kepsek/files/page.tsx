import { KurikulumFiles } from "@/components/kurikulum/KurikulumFiles";

export const metadata = {
  title: "Berkas Akademik - Kepsek | Learnix LMS",
  description:
    "Repositori berkas pembelajaran, materi, dan lampiran tugas seluruh kelas secara read-only",
};

export default function KepsekFilesPage() {
  return (
    <KurikulumFiles
      apiEndpoint="/api/kepsek/files"
      portalLabel="Portal Kepala Sekolah"
    />
  );
}
