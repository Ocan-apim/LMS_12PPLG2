import { NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { syncSingleStudentRombelEnrollment } from "@/lib/rombel-enrollment";
import { requireRole } from "@/lib/session";
import { User, ClassModel } from "@/models";
import { ensureUserEmailIndex } from "@/models/User";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_req: Request, context: RouteContext) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const student = await User.findOne({ _id: id, role: "siswa" })
      .populate("classId", "name grade")
      .populate("departmentId", "name code")
      .select("-password");

    if (!student) {
      return NextResponse.json({ success: false, message: "Siswa tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: student });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PUT(req: Request, context: RouteContext) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();
    await ensureUserEmailIndex();
    const body = await req.json();

    const currentStudent = await User.findOne({ _id: id, role: "siswa" });
    if (!currentStudent) {
      return NextResponse.json({ success: false, message: "Siswa tidak ditemukan" }, { status: 404 });
    }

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
      isActive,
    } = body;

    const setFields: Record<string, unknown> = {};
    const unsetFields: Record<string, 1> = {};

    // Handle optional email for Siswa:
    // - omitted (undefined): preserve existing email
    // - null / empty string: unset email cleanly (never store "")
    // - non-empty string: validate format and uniqueness
    if (Object.prototype.hasOwnProperty.call(body, "email") && email !== undefined) {
      if (email === null || (typeof email === "string" && email.trim() === "")) {
        unsetFields.email = 1;
      } else if (typeof email !== "string") {
        return NextResponse.json(
          { success: false, message: "Format email tidak valid" },
          { status: 400 }
        );
      } else {
        const normalizedEmail = email.trim().toLowerCase();
        if (!EMAIL_REGEX.test(normalizedEmail)) {
          return NextResponse.json(
            { success: false, message: "Format email tidak valid" },
            { status: 400 }
          );
        }
        const existingEmail = await User.findOne({
          email: normalizedEmail,
          _id: { $ne: id },
        })
          .select("_id")
          .lean();
        if (existingEmail) {
          return NextResponse.json(
            { success: false, message: `Email ${normalizedEmail} sudah digunakan` },
            { status: 400 }
          );
        }
        setFields.email = normalizedEmail;
      }
    }

    // Check if class changed
    const hasClassId = Object.prototype.hasOwnProperty.call(body, "classId");
    const oldClassId = currentStudent.classId?.toString();
    const newClassId = hasClassId
      ? classId
        ? classId.toString()
        : null
      : oldClassId || null;

    let resolvedDepartmentId =
      departmentId !== undefined
        ? departmentId || undefined
        : currentStudent.departmentId;
    let resolvedGrade = grade !== undefined ? grade : currentStudent.grade;

    if (hasClassId && oldClassId && oldClassId !== newClassId) {
      await ClassModel.findByIdAndUpdate(oldClassId, {
        $pull: { studentIds: id },
      });
    }

    if (newClassId) {
      const targetClass = await ClassModel.findById(newClassId);
      if (targetClass) {
        if (targetClass.departmentId) {
          resolvedDepartmentId = targetClass.departmentId;
        }
        if (targetClass.grade) {
          resolvedGrade = targetClass.grade;
        }
      }
      if (hasClassId && oldClassId !== newClassId) {
        await ClassModel.findByIdAndUpdate(newClassId, {
          $addToSet: { studentIds: id },
        });
      }
    }

    if (name !== undefined) setFields.name = String(name).trim();
    if (nis !== undefined || nisn !== undefined) {
      const resolvedNis = (nis || nisn || "").toString().trim();
      const resolvedNisn = (nisn || nis || "").toString().trim();
      if (resolvedNis) setFields.nis = resolvedNis;
      if (resolvedNisn) setFields.nisn = resolvedNisn;
    }
    if (gender !== undefined) setFields.gender = gender;
    if (birthPlace !== undefined) setFields.birthPlace = birthPlace;
    if (birthDate !== undefined) {
      if (birthDate) {
        setFields.birthDate = new Date(birthDate);
      } else {
        unsetFields.birthDate = 1;
      }
    }
    if (resolvedGrade !== undefined) setFields.grade = resolvedGrade;
    if (resolvedDepartmentId !== undefined) {
      setFields.departmentId = resolvedDepartmentId;
    } else if (Object.prototype.hasOwnProperty.call(body, "departmentId") && !departmentId) {
      unsetFields.departmentId = 1;
    }
    if (hasClassId) {
      if (newClassId) {
        setFields.classId = newClassId;
      } else {
        unsetFields.classId = 1;
      }
    }
    if (academicYear !== undefined) setFields.academicYear = academicYear;
    if (isActive !== undefined) setFields.isActive = isActive;

    const updateQuery: Record<string, unknown> = {};
    if (Object.keys(setFields).length > 0) updateQuery.$set = setFields;
    if (Object.keys(unsetFields).length > 0) updateQuery.$unset = unsetFields;

    const updated = await User.findOneAndUpdate(
      { _id: id, role: "siswa" },
      updateQuery,
      { new: true, runValidators: true }
    )
      .populate("classId", "name grade")
      .populate("departmentId", "name code")
      .select("-password");

    if (newClassId && isActive !== false) {
      await syncSingleStudentRombelEnrollment(id, newClassId);
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (err: unknown) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      return NextResponse.json(
        { success: false, message: "Email sudah digunakan oleh pengguna lain" },
        { status: 400 }
      );
    }
    const message = err instanceof Error ? err.message : "Gagal memperbarui data siswa";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const student = await User.findOne({ _id: id, role: "siswa" });
    if (!student) {
      return NextResponse.json({ success: false, message: "Siswa tidak ditemukan" }, { status: 404 });
    }

    // Remove from class
    if (student.classId) {
      await ClassModel.findByIdAndUpdate(student.classId, {
        $pull: { studentIds: id },
      });
    }

    await User.findByIdAndDelete(id);

    return NextResponse.json({ success: true, message: "Siswa berhasil dihapus" });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal menghapus siswa";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
