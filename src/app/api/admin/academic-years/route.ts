import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  AcademicYear,
  CourseClass,
  HomeroomAssignment,
  SchoolSetting,
  StudentEnrollment,
} from "@/models";
import { resolveAcademicYearStatus } from "@/lib/academic-year-pure";

export async function GET() {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const [years, enrollmentCounts, homeroomCounts, courseCounts] =
      await Promise.all([
        AcademicYear.find().sort({ name: -1, semester: -1 }).lean<
          Array<{
            _id: unknown;
            name: string;
            semester: "Ganjil" | "Genap";
            isActive: boolean;
            status?: "Persiapan" | "Aktif" | "Arsip";
          }>
        >(),
        StudentEnrollment.aggregate([
          { $group: { _id: "$academicYearId", count: { $sum: 1 } } },
        ]),
        HomeroomAssignment.aggregate([
          {
            $match: { teacherId: { $ne: null } },
          },
          { $group: { _id: "$academicYearId", count: { $sum: 1 } } },
        ]),
        CourseClass.aggregate([
          { $group: { _id: "$academicYear", count: { $sum: 1 } } },
        ]),
      ]);

    const enrollMap = new Map<string, number>(
      enrollmentCounts.map((e: { _id: unknown; count: number }) => [
        String(e._id),
        e.count,
      ])
    );
    const homeroomMap = new Map<string, number>(
      homeroomCounts.map((h: { _id: unknown; count: number }) => [
        String(h._id),
        h.count,
      ])
    );
    const courseMap = new Map<string, number>(
      courseCounts.map((c: { _id: string; count: number }) => [
        String(c._id || ""),
        c.count,
      ])
    );

    const enriched = years.map((y) => {
      const label = `${y.name} - ${y.semester}`;
      return {
        ...y,
        status: resolveAcademicYearStatus(y),
        enrollmentCount: enrollMap.get(String(y._id)) || 0,
        homeroomCount: homeroomMap.get(String(y._id)) || 0,
        courseClassCount:
          (courseMap.get(label) || 0) + (courseMap.get(y.name) || 0),
      };
    });

    return NextResponse.json({ success: true, data: enriched });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat tahun ajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const body = await req.json();

    const { name, semester, isActive, status, startDate, endDate } = body;

    if (!name || !semester) {
      return NextResponse.json(
        {
          success: false,
          message: "Nama tahun ajaran dan semester wajib diisi",
        },
        { status: 400 }
      );
    }

    const cleanName = String(name).trim();
    if (!/^\d{4}\/\d{4}$/.test(cleanName)) {
      return NextResponse.json(
        {
          success: false,
          message: "Format tahun ajaran harus YYYY/YYYY (contoh: 2026/2027)",
        },
        { status: 400 }
      );
    }

    const existing = await AcademicYear.findOne({
      name: cleanName,
      semester,
    }).lean();
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          message: `Tahun ajaran ${cleanName} (${semester}) sudah terdaftar`,
        },
        { status: 409 }
      );
    }

    const willActivate = Boolean(isActive) || status === "Aktif";
    const resolvedStatus = willActivate
      ? "Aktif"
      : status === "Arsip"
        ? "Arsip"
        : "Persiapan";

    if (willActivate) {
      await AcademicYear.updateMany(
        { isActive: true },
        { $set: { isActive: false, status: "Arsip", archivedAt: new Date() } }
      );
    }

    const year = await AcademicYear.create({
      name: cleanName,
      semester,
      isActive: willActivate,
      status: resolvedStatus,
      archivedAt: resolvedStatus === "Arsip" ? new Date() : null,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
    });

    if (willActivate) {
      await SchoolSetting.findOneAndUpdate(
        {},
        { currentAcademicYear: `${year.name} - ${year.semester}` },
        { upsert: true }
      );
    }

    return NextResponse.json({ success: true, data: year }, { status: 201 });
  } catch (err: unknown) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Tahun ajaran dan semester tersebut sudah terdaftar",
        },
        { status: 409 }
      );
    }
    const message =
      err instanceof Error ? err.message : "Gagal membuat tahun ajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
