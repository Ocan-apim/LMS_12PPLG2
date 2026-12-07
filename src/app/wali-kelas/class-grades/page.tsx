import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";
import { GURU_HOME } from "@/lib/navigation";
import { getActiveHomeroomClass } from "@/lib/wali-kelas";
import {
  buildWaliKelasClassGradesView,
  getWaliKelasAcademicDataset,
} from "@/lib/wali-kelas-academic";
import { WaliKelasClassGrades } from "@/components/wali-kelas/WaliKelasClassGrades";

export const dynamic = "force-dynamic";

export default async function WaliKelasClassGradesPage() {
  const { session } = await requireSession();
  if (!session || session.role !== "guru") redirect(GURU_HOME);

  const homeroomClass = await getActiveHomeroomClass(session.id);
  if (!homeroomClass) redirect(GURU_HOME);

  const dataset = await getWaliKelasAcademicDataset(homeroomClass);
  const view = buildWaliKelasClassGradesView(dataset);

  if (view.unauthorizedSubject || !view.data) {
    redirect(GURU_HOME);
  }

  return <WaliKelasClassGrades initialData={view.data} />;
}
