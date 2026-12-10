import { Suspense } from "react";
import { AdminTeacherAssignments } from "@/components/admin/AdminTeacherAssignments";

export default function AdminTeacherAssignmentsPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-slate-400">
          Memuat halaman penugasan mapel...
        </div>
      }
    >
      <AdminTeacherAssignments />
    </Suspense>
  );
}
