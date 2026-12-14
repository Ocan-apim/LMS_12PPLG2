import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  isSpecialSubjectCategory,
  normalizeSubjectCategory,
  parseApplicableGrades,
} from "@/lib/subject-classification";
import { Subject } from "@/models";

export async function GET(req: Request) {
  const { error } = await requireRole(["admin", "kurikulum"]);
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    const departmentId = searchParams.get("departmentId");
    const grade = searchParams.get("grade");
    const search = searchParams.get("search");

    const query: Record<string, unknown> = { isActive: true };
    const andConditions: Record<string, unknown>[] = [];

    if (category && category !== "all") {
      if (category === "Khusus Jurusan" || category === "Kejuruan") {
        query.category = { $in: ["Khusus Jurusan", "Kejuruan"] };
      } else {
        query.category = category;
      }
    }
    if (departmentId && departmentId !== "all") {
      query.departmentId = departmentId;
    }
    if (grade && grade !== "all") {
      const numericGrade = Number(grade);
      if (numericGrade === 10 || numericGrade === 11 || numericGrade === 12) {
        andConditions.push({
          $or: [
            { applicableGrades: numericGrade },
            {
              $and: [
                {
                  $or: [
                    { applicableGrades: { $exists: false } },
                    { applicableGrades: { $size: 0 } },
                  ],
                },
                { grade: { $in: [String(numericGrade), "Semua"] } },
              ],
            },
          ],
        });
      } else {
        query.grade = grade;
      }
    }
    if (search) {
      andConditions.push({
        $or: [
          { name: { $regex: search, $options: "i" } },
          { code: { $regex: search, $options: "i" } },
        ],
      });
    }
    if (andConditions.length > 0) {
      query.$and = andConditions;
    }

    const subjects = await Subject.find(query)
      .populate("departmentId", "name code")
      .populate("teacherIds", "name email nip kodeGuru degree")
      .sort({ category: 1, name: 1 })
      .lean();

    return NextResponse.json({ success: true, data: subjects });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat mata pelajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const body = await req.json();

    const {
      name,
      code,
      category,
      departmentId,
      applicableGrades,
      grade,
      description,
    } = body;

    if (!name || !code) {
      return NextResponse.json(
        { success: false, message: "Nama dan kode mata pelajaran wajib diisi" },
        { status: 400 }
      );
    }

    const existing = await Subject.findOne({ code: code.toUpperCase().trim() });
    if (existing) {
      return NextResponse.json(
        { success: false, message: `Mata pelajaran dengan kode ${code} sudah ada` },
        { status: 400 }
      );
    }

    const normalizedCategory = normalizeSubjectCategory(category);
    if (isSpecialSubjectCategory(normalizedCategory) && !departmentId) {
      return NextResponse.json(
        { success: false, message: "Jurusan wajib dipilih untuk mata pelajaran Khusus Jurusan" },
        { status: 400 }
      );
    }

    let resolvedGrades = [10, 11, 12];
    if (applicableGrades !== undefined) {
      const parsed = parseApplicableGrades(applicableGrades);
      if (parsed.error) {
        return NextResponse.json(
          { success: false, message: parsed.error },
          { status: 400 }
        );
      }
      resolvedGrades = parsed.grades;
    } else if (grade && grade !== "Semua") {
      const parsed = parseApplicableGrades(grade);
      if (parsed.grades.length > 0) {
        resolvedGrades = parsed.grades;
      }
    }

    const subject = await Subject.create({
      name: name.trim(),
      code: code.toUpperCase().trim(),
      category: normalizedCategory,
      departmentId:
        isSpecialSubjectCategory(normalizedCategory) && departmentId
          ? departmentId
          : undefined,
      applicableGrades: resolvedGrades,
      grade:
        resolvedGrades.length === 3 ? "Semua" : resolvedGrades.join(","),
      teacherIds: [],
      description,
      isActive: true,
    });

    const populated = await Subject.findById(subject._id)
      .populate("departmentId", "name code")
      .populate("teacherIds", "name email nip kodeGuru degree");

    return NextResponse.json({ success: true, data: populated }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal menambahkan mata pelajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
