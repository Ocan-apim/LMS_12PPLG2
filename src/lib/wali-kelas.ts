import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { isForeignRombelRequested } from "@/lib/wali-kelas-pure";
import { ClassModel } from "@/models";
import type { SessionUser } from "@/types";

export type HomeroomClassInfo = {
  id: string;
  name: string;
  grade: string;
  academicYear: string;
  studentCount: number;
};

/**
 * Single source of truth for Wali Kelas eligibility.
 * A Guru is eligible only while an ACTIVE class lists them as homeroomTeacherId.
 * Revoking/reassigning the homeroom teacher on the class immediately revokes eligibility.
 */
export async function getActiveHomeroomClass(
  teacherId: string
): Promise<HomeroomClassInfo | null> {
  if (!teacherId || !mongoose.Types.ObjectId.isValid(teacherId)) return null;
  await connectDB();

  const cls = (await ClassModel.findOne({
    homeroomTeacherId: new mongoose.Types.ObjectId(teacherId),
    isActive: true,
  })
    .sort({ name: 1 })
    .select("name grade academicYear studentIds")
    .lean()) as {
    _id: unknown;
    name: string;
    grade: string;
    academicYear: string;
    studentIds?: unknown[];
  } | null;

  if (!cls) return null;

  return {
    id: String(cls._id),
    name: cls.name,
    grade: cls.grade,
    academicYear: cls.academicYear,
    studentCount: Array.isArray(cls.studentIds) ? cls.studentIds.length : 0,
  };
}

export async function isEligibleForWaliKelas(
  session: Pick<SessionUser, "id" | "role">
): Promise<boolean> {
  if (session.role !== "guru") return false;
  return Boolean(await getActiveHomeroomClass(session.id));
}

/**
 * API/route-handler guard: authenticated, activated Guru with an active Wali Kelas assignment.
 * Never trusts client mode state.
 */
export async function requireWaliKelas(): Promise<
  | { session: SessionUser; homeroomClass: HomeroomClassInfo; error: null }
  | { session: null; homeroomClass: null; error: NextResponse }
> {
  const { session, error } = await requireRole("guru");
  if (error || !session) {
    return {
      session: null,
      homeroomClass: null,
      error:
        error ??
        NextResponse.json(
          { success: false, message: "Unauthorized" },
          { status: 401 }
        ),
    };
  }

  const homeroomClass = await getActiveHomeroomClass(session.id);
  if (!homeroomClass) {
    return {
      session: null,
      homeroomClass: null,
      error: NextResponse.json(
        {
          success: false,
          message: "Akses ditolak: Anda tidak memiliki penugasan Wali Kelas aktif.",
        },
        { status: 403 }
      ),
    };
  }

  return { session, homeroomClass, error: null };
}

/**
 * Enforces that client requests cannot target or bypass into another rombel
 * via query parameters (`classId` or `rombelId`).
 */
export function rejectForeignRombelParam(
  req: Request,
  homeroomClass: HomeroomClassInfo
): NextResponse | null {
  if (isForeignRombelRequested(req.url, homeroomClass.id)) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Akses ditolak: Anda tidak memiliki akses ke data rombel lain.",
      },
      { status: 403 }
    );
  }
  return null;
}
