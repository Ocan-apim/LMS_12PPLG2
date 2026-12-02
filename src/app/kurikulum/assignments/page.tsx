import { Suspense } from "react";
import { KurikulumTeacherAssignments } from "@/components/kurikulum/KurikulumTeacherAssignments";

export default function KurikulumAssignmentsPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-slate-400">
          Memuat halaman penugasan mapel...
        </div>
      }
    >
      <KurikulumTeacherAssignments />
    </Suspense>
  );
}
