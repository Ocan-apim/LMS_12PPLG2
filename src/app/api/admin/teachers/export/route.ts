import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { buildAdminTeachersExportWorkbook } from "@/lib/admin-excel";
import { resolveAccountStatus } from "@/lib/activation";
import { AcademicAssignment, ClassModel, User } from "@/models";

export async function GET() {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();

    const [teachers, activeClasses, allAssignments] = await Promise.all([
      User.find({ role: "guru", isActive: true })
        .populate("subjects", "name code")
        .populate("homeroomClassId", "name grade")
        .sort({ name: 1 })
        .select("-password")
        .lean() as unknown as Promise<
        Array<{
          _id: unknown;
          name?: string;
          kodeGuru?: string;
          degree?: string;
          nip?: string;
          email?: string;
          loginUsername?: string;
          subjects?: Array<{ _id?: unknown; name?: string; code?: string }>;
          homeroomClassId?: { _id?: unknown; name?: string } | null;
          phone?: string;
          tahunBergabung?: string;
          joinYear?: number;
          joinDate?: Date | string;
          role: string;
          isActivated?: boolean;
          mustChangePassword?: boolean;
        }>
      >,
      ClassModel.find({ isActive: true, homeroomTeacherId: { $ne: null } })
        .select("_id name homeroomTeacherId")
        .lean() as unknown as Promise<
        Array<{ _id: unknown; name?: string; homeroomTeacherId?: unknown }>
      >,
      AcademicAssignment.find({ isActive: true })
        .populate("subjectId", "name code")
        .populate("classId", "name isActive")
        .lean() as unknown as Promise<
        Array<{
          teacherId?: unknown;
          subjectId?: { _id?: unknown; name?: string } | null;
          classId?: { _id?: unknown; name?: string; isActive?: boolean } | null;
        }>
      >,
    ]);

    const walasByTeacherId = new Map<string, string>();
    for (const c of activeClasses) {
      if (c.homeroomTeacherId && c.name) {
        walasByTeacherId.set(String(c.homeroomTeacherId), c.name);
      }
    }

    const teacherAssignmentsMap = new Map<string, Map<string, Set<string>>>();
    for (const aa of allAssignments) {
      if (!aa.teacherId || !aa.subjectId?.name) continue;
      if (aa.classId && aa.classId.isActive === false) continue;
      const tid = String(aa.teacherId);
      let subMap = teacherAssignmentsMap.get(tid);
      if (!subMap) {
        subMap = new Map<string, Set<string>>();
        teacherAssignmentsMap.set(tid, subMap);
      }
      const rombelSet = subMap.get(aa.subjectId.name) || new Set<string>();
      if (aa.classId?.name) rombelSet.add(aa.classId.name);
      subMap.set(aa.subjectId.name, rombelSet);
    }

    const buffer = buildAdminTeachersExportWorkbook(
      teachers.map((t) => {
        const tid = String(t._id);
        const subMap =
          teacherAssignmentsMap.get(tid) || new Map<string, Set<string>>();

        for (const s of t.subjects || []) {
          if (s?.name && !subMap.has(s.name)) {
            subMap.set(s.name, new Set<string>());
          }
        }

        const subjectNames = Array.from(subMap.keys()).sort((a, b) =>
          a.localeCompare(b, "id")
        );
        const rombelSummaries = subjectNames.map((subName) => {
          const rombels = Array.from(subMap.get(subName) || []).sort((a, b) =>
            a.localeCompare(b, "id")
          );
          return rombels.length > 0
            ? `${subName} (${rombels.join(", ")})`
            : `${subName} (Belum ada rombel)`;
        });

        const homeroomName =
          walasByTeacherId.get(tid) || t.homeroomClassId?.name || null;

        const joinYearLabel =
          t.tahunBergabung ||
          (t.joinYear ? String(t.joinYear) : null) ||
          (t.joinDate ? String(new Date(t.joinDate).getUTCFullYear()) : null);

        const statusInfo = resolveAccountStatus({
          role: t.role,
          isActivated: t.isActivated,
          mustChangePassword: t.mustChangePassword,
        });

        return {
          name: t.name,
          kodeGuru: t.kodeGuru,
          degree: t.degree,
          nip: t.nip,
          email: t.email,
          loginUsername: t.loginUsername,
          subjectsSummary:
            subjectNames.length > 0 ? subjectNames.join(", ") : "-",
          rombelsSummary:
            rombelSummaries.length > 0 ? rombelSummaries.join("; ") : "-",
          homeroomClassName: homeroomName || "-",
          phone: t.phone,
          joinYearLabel,
          activationStatusLabel: statusInfo.accountStatus,
        };
      })
    );

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="Data_Guru.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal mengekspor data guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
