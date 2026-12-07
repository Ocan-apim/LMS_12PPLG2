import { redirect } from "next/navigation";
import { requireSession } from "@/lib/session";
import { GURU_HOME } from "@/lib/navigation";
import { getActiveHomeroomClass } from "@/lib/wali-kelas";
import { getWaliKelasAcademicDataset } from "@/lib/wali-kelas-academic";
import { WaliKelasGrades } from "@/components/wali-kelas/WaliKelasGrades";

export const dynamic = "force-dynamic";

export default async function WaliKelasGradesPage() {
  const { session } = await requireSession();
  if (!session || session.role !== "guru") redirect(GURU_HOME);

  const homeroomClass = await getActiveHomeroomClass(session.id);
  if (!homeroomClass) redirect(GURU_HOME);

  const dataset = await getWaliKelasAcademicDataset(homeroomClass);

  return (
    <WaliKelasGrades
      initialData={{
        homeroomClass: dataset.homeroomClass,
        appliedFilters: dataset.appliedFilters,
        availableAcademicYears: dataset.availableAcademicYears,
        availableSemesters: dataset.availableSemesters,
        subjects: dataset.subjects,
        studentOptions: dataset.students.map((s) => ({
          studentId: s.studentId,
          name: s.name,
          nis: s.nis,
        })),
        students: dataset.students,
        gradingPolicy: dataset.gradingPolicy,
      }}
    />
  );
}
