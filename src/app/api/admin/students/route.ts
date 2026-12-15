import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { User, ClassModel, CourseClass } from "@/models";
import { ensureUserEmailIndex } from "@/models/User";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search");
    const classId = searchParams.get("classId");
    const departmentId = searchParams.get("departmentId");
    const grade = searchParams.get("grade");
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.max(1, Number(searchParams.get("limit")) || 20);

    const query: Record<string, unknown> = {
      role: "siswa",
      isActive: true,
    };

    if (classId && classId !== "all") {
      query.classId = classId;
    }
    if (departmentId && departmentId !== "all") {
      query.departmentId = departmentId;
    }
    if (grade && grade !== "all") {
      query.grade = grade;
    }
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { nis: { $regex: search, $options: "i" } },
        { nisn: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }

    const total = await User.countDocuments(query);
    const students = await User.find(query)
      .populate("classId", "name grade")
      .populate("departmentId", "name code")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select("-password")
      .lean();

    return NextResponse.json({
      success: true,
      data: students,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat siswa";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    await ensureUserEmailIndex();
    const body = await req.json();

    const {
      name,
      nis,
      nisn,
      gender,
      birthPlace,
      birthDate,
      grade,
      departmentId,
      classId,
      academicYear,
      email,
      password,
    } = body;

    const cleanNis = (nis || nisn || "").toString().trim();
    const cleanNisn = (nisn || nis || "").toString().trim();

    if (!name || (!cleanNis && !cleanNisn)) {
      return NextResponse.json(
        { success: false, message: "Nama lengkap dan NIS / NISN wajib diisi" },
        { status: 400 }
      );
    }

    const duplicateChecks = [];
    if (cleanNis) duplicateChecks.push({ nis: cleanNis });
    if (cleanNisn) duplicateChecks.push({ nisn: cleanNisn });

    const existingStudent = await User.findOne({
      role: "siswa",
      $or: duplicateChecks,
    });

    if (existingStudent) {
      return NextResponse.json(
        { success: false, message: `Siswa dengan NIS/NISN (${cleanNis}) sudah terdaftar` },
        { status: 400 }
      );
    }

    let normalizedEmail: string | undefined;
    if (email !== undefined && email !== null) {
      if (typeof email !== "string") {
        return NextResponse.json(
          { success: false, message: "Format email tidak valid" },
          { status: 400 }
        );
      }
      const trimmedEmail = email.trim().toLowerCase();
      if (trimmedEmail.length > 0) {
        if (!EMAIL_REGEX.test(trimmedEmail)) {
          return NextResponse.json(
            { success: false, message: "Format email tidak valid" },
            { status: 400 }
          );
        }
        const existingEmail = await User.findOne({ email: trimmedEmail });
        if (existingEmail) {
          return NextResponse.json(
            { success: false, message: `Email ${trimmedEmail} sudah digunakan` },
            { status: 400 }
          );
        }
        normalizedEmail = trimmedEmail;
      }
    }

    const hashedPassword = await bcrypt.hash(password || "password123", 10);

    let resolvedDepartmentId = departmentId || undefined;
    let resolvedGrade = grade;

    if (classId) {
      if (!mongoose.Types.ObjectId.isValid(String(classId))) {
        return NextResponse.json(
          { success: false, message: "Format ID rombel tidak valid" },
          { status: 400 }
        );
      }

      const targetClass = await ClassModel.findOne({
        _id: classId,
        isActive: true,
      }).lean<{
        _id: mongoose.Types.ObjectId;
        grade?: string;
        departmentId?: mongoose.Types.ObjectId;
      } | null>();

      if (!targetClass) {
        return NextResponse.json(
          {
            success: false,
            message: "Rombel kelas yang dipilih tidak ditemukan atau tidak aktif",
          },
          { status: 400 }
        );
      }

      if (grade && String(targetClass.grade) !== String(grade)) {
        return NextResponse.json(
          {
            success: false,
            message: `Rombel yang dipilih berada pada Kelas ${targetClass.grade}, tidak sesuai dengan Kelas ${grade} yang dipilih.`,
          },
          { status: 400 }
        );
      }

      if (
        departmentId &&
        targetClass.departmentId &&
        String(targetClass.departmentId) !== String(departmentId)
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Rombel yang dipilih tidak sesuai dengan jurusan yang dipilih.",
          },
          { status: 400 }
        );
      }

      if (targetClass.departmentId) {
        resolvedDepartmentId = targetClass.departmentId;
      }
      if (targetClass.grade) {
        resolvedGrade = targetClass.grade;
      }
    }

    const student = await User.create({
      name: String(name).trim(),
      ...(normalizedEmail ? { email: normalizedEmail } : {}),
      password: hashedPassword,
      role: "siswa",
      nis: cleanNis,
      nisn: cleanNisn,
      gender: gender || "Laki-laki",
      birthPlace,
      birthDate: birthDate ? new Date(birthDate) : undefined,
      grade: resolvedGrade,
      departmentId: resolvedDepartmentId,
      classId: classId || undefined,
      academicYear: academicYear || "2024/2025 - Genap",
      isActive: true,
    });

    // If classId provided, add student to ClassModel and sync to existing CourseClass
    if (classId) {
      await ClassModel.findByIdAndUpdate(classId, {
        $addToSet: { studentIds: student._id },
      });
      await CourseClass.updateMany(
        {
          $or: [
            { classRombelId: classId },
            { assignedRombelIds: classId },
          ],
        },
        { $addToSet: { studentIds: student._id } }
      );
    }

    const populated = await User.findById(student._id)
      .populate("classId", "name grade")
      .populate("departmentId", "name code")
      .select("-password");

    return NextResponse.json({ success: true, data: populated }, { status: 201 });
  } catch (err: unknown) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      return NextResponse.json(
        { success: false, message: "Email atau NIS/NISN sudah digunakan" },
        { status: 400 }
      );
    }
    const message = err instanceof Error ? err.message : "Gagal menambahkan siswa";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
