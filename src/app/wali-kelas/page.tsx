import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";
import { GURU_HOME } from "@/lib/navigation";
import { getActiveHomeroomClass } from "@/lib/wali-kelas";
import { getWaliKelasAcademicDataset } from "@/lib/wali-kelas-academic";
import { WaliKelasDashboard } from "@/components/wali-kelas/WaliKelasDashboard";

export const dynamic = "force-dynamic";

export default async function WaliKelasHomePage() {
  const { session } = await requireSession();
  if (!session || session.role !== "guru") redirect(GURU_HOME);

  const homeroomClass = await getActiveHomeroomClass(session.id);
  if (!homeroomClass) redirect(GURU_HOME);

  const dataset = await getWaliKelasAcademicDataset(homeroomClass);

  return (
    <WaliKelasDashboard
      initialData={{
        homeroomClass: dataset.homeroomClass,
        appliedFilters: dataset.appliedFilters,
        availableAcademicYears: dataset.availableAcademicYears,
        availableSemesters: dataset.availableSemesters,
        dashboard: dataset.dashboard,
        gradingPolicy: dataset.gradingPolicy,
      }}
    />
  );
}
