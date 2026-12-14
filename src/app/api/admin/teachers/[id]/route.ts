import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import {
  isUsernameAvailableForRole,
  validateUsername,
} from "@/lib/activation";
import {
  getTeacherDeletionSummary,
  deleteTeacherAndClasses,
} from "@/lib/teacher-class-cleanup";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { User, ClassModel, ensureUserKodeGuruIndex } from "@/models";
import { getTeacherAssignedSubjectsAndRombels } from "@/lib/teacher-subject-assignments";
import { validateKodeGuru } from "@/lib/kode-guru";
import {
  ensureHomeroomIndexOrErrorResponse,
  isHomeroomUniqueIndexError,
  isMongoDuplicateKeyError,
} from "@/lib/homeroom-index";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_req: Request, context: RouteContext) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const teacher = await User.findOne({ _id: id, role: "guru" })
      .populate("subjects", "name code category")
      .populate("homeroomClassId", "name grade")
      .select("-password")
      .lean();

    if (!teacher) {
      return NextResponse.json(
        { success: false, message: "Guru tidak ditemukan" },
        { status: 404 }
      );
    }

    const [deletionSummary, subjectAssignments] = await Promise.all([
      getTeacherDeletionSummary(id),
      getTeacherAssignedSubjectsAndRombels(id),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        ...teacher,
        subjectAssignments,
        deletionSummary,
      },
      subjectAssignments,
      deletionSummary,
    });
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
    const body = await req.json();

    const currentTeacher = await User.findOne({ _id: id, role: "guru" });
    if (!currentTeacher) {
      return NextResponse.json(
        { success: false, message: "Guru tidak ditemukan" },
        { status: 404 }
      );
    }

    const {
      name,
      kodeGuru,
      nip,
      email,
      loginUsername,
      username,
      degree,
      lastEducation,
      photoUrl,
      subjects,
      subjectAssignments,
      joinDate,
      tahunBergabung,
      isHomeroomTeacher,
      homeroomClassId,
      phone,
      isActive,
      isActivated,
      mustChangePassword,
      requireActivation,
    } = body;

    if (subjects !== undefined || subjectAssignments !== undefined) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Penugasan mata pelajaran dan rombel guru dikelola oleh peran Kurikulum.",
        },
        { status: 403 }
      );
    }

    // Handle homeroom class updates
    const oldClassId = currentTeacher.homeroomClassId?.toString();
    const newClassId =
      isHomeroomTeacher && homeroomClassId
        ? homeroomClassId.toString()
        : isHomeroomTeacher === undefined && oldClassId
          ? oldClassId
          : null;

    if (isHomeroomTeacher !== undefined || homeroomClassId !== undefined) {
      const indexErrorResponse = await ensureHomeroomIndexOrErrorResponse();
      if (indexErrorResponse) return indexErrorResponse;
    }

    if (newClassId && oldClassId !== newClassId) {
      const existingClass = await ClassModel.findById(newClassId);
      if (
        existingClass?.homeroomTeacherId &&
        existingClass.homeroomTeacherId.toString() !== id
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `Kelas ${existingClass.name} sudah memiliki wali kelas lain.`,
          },
          { status: 400 }
        );
      }
    }

    if (oldClassId && oldClassId !== newClassId) {
      await ClassModel.findByIdAndUpdate(oldClassId, {
        $unset: { homeroomTeacherId: 1 },
      });
    }

    if (newClassId && oldClassId !== newClassId) {
      await ClassModel.findByIdAndUpdate(newClassId, {
        homeroomTeacherId: id,
      });
    }

    const setFields: Record<string, unknown> = {};
    if (name !== undefined) setFields.name = name.trim();
    if (kodeGuru !== undefined) {
      const trimmedKode = typeof kodeGuru === "string" ? kodeGuru.trim() : "";
      if (!trimmedKode) {
        if (currentTeacher.kodeGuru) {
          return NextResponse.json(
            {
              success: false,
              message: "Kode Guru tidak dapat dikosongkan setelah ditetapkan.",
            },
            { status: 400 }
          );
        }
      } else {
        const kodeValidation = validateKodeGuru(kodeGuru);
        if (!kodeValidation.valid) {
          return NextResponse.json(
            { success: false, message: kodeValidation.error },
            { status: 400 }
          );
        }
        await ensureUserKodeGuruIndex();
        const conflictingTeacher = await User.findOne({
          kodeGuru: kodeValidation.value,
          _id: { $ne: id },
        })
          .select("_id name")
          .lean();
        if (conflictingTeacher) {
          return NextResponse.json(
            {
              success: false,
              message: `Kode Guru ${kodeValidation.value} sudah digunakan oleh ${(conflictingTeacher as { name?: string }).name || "guru lain"}.`,
            },
            { status: 409 }
          );
        }
        setFields.kodeGuru = kodeValidation.value;
      }
    }
    if (nip !== undefined) setFields.nip = nip ? nip.trim() : undefined;
    if (email !== undefined)
      setFields.email = email ? email.toLowerCase().trim() : currentTeacher.email;
    if (degree !== undefined)
      setFields.degree = degree ? degree.trim() : undefined;
    if (
      typeof lastEducation === "string" &&
      lastEducation.trim().length > 0
    ) {
      setFields.lastEducation = lastEducation.trim();
    }
    if (photoUrl !== undefined) setFields.photoUrl = photoUrl;
    if (joinDate !== undefined)
      setFields.joinDate = joinDate ? new Date(joinDate) : currentTeacher.joinDate;
    if (isHomeroomTeacher !== undefined)
      setFields.isHomeroomTeacher = Boolean(isHomeroomTeacher && newClassId);
    if (phone !== undefined) setFields.phone = phone;
    if (isActive !== undefined) setFields.isActive = isActive;

    // Optional explicit loginUsername update by Admin (changing official name never alters loginUsername)
    const rawRequestedUsername =
      loginUsername !== undefined ? loginUsername : username;
    if (
      typeof rawRequestedUsername === "string" &&
      rawRequestedUsername.trim().length > 0 &&
      rawRequestedUsername.trim().toLowerCase() !==
        (currentTeacher.loginUsername || "").toLowerCase()
    ) {
      const validation = validateUsername(rawRequestedUsername);
      if (!validation.valid) {
        return NextResponse.json(
          { success: false, message: validation.message },
          { status: 400 }
        );
      }
      const available = await isUsernameAvailableForRole(
        validation.username,
        "guru",
        id
      );
      if (!available) {
        return NextResponse.json(
          {
            success: false,
            message: "Username sudah digunakan oleh akun Guru lain",
          },
          { status: 400 }
        );
      }
      setFields.loginUsername = validation.username;
    }

    // Preserve existing tahunBergabung/joinYear (non-editable for all roles)
    if (!currentTeacher.tahunBergabung && tahunBergabung !== undefined) {
      setFields.tahunBergabung = tahunBergabung
        ? String(tahunBergabung).trim()
        : undefined;
      const parsedYear = parseInt(String(tahunBergabung), 10);
      if (!isNaN(parsedYear)) {
        setFields.joinYear = parsedYear;
      }
    }

    const updateQuery: {
      $set: Record<string, unknown>;
      $unset?: Record<string, 1>;
    } = {
      $set: setFields,
    };

    if (isHomeroomTeacher !== undefined) {
      if (newClassId) {
        updateQuery.$set.homeroomClassId = newClassId;
      } else {
        updateQuery.$unset = { homeroomClassId: 1 };
      }
    }

    if (
      body.password &&
      typeof body.password === "string" &&
      body.password.trim()
    ) {
      updateQuery.$set.password = await bcrypt.hash(body.password.trim(), 10);
      if (requireActivation === true || mustChangePassword === true) {
        updateQuery.$set.isActivated = false;
        updateQuery.$set.mustChangePassword = true;
      }
    }

    if (typeof isActivated === "boolean") {
      updateQuery.$set.isActivated = isActivated;
      if (isActivated) {
        updateQuery.$set.mustChangePassword = false;
      }
    }
    if (typeof mustChangePassword === "boolean") {
      updateQuery.$set.mustChangePassword = mustChangePassword;
    }

    const updated = await User.findByIdAndUpdate(id, updateQuery, {
      new: true,
      runValidators: true,
    })
      .populate({
        path: "subjects",
        select: "name code category departmentId",
        populate: { path: "departmentId", select: "name code" },
      })
      .populate("homeroomClassId", "name grade")
      .select("-password");

    const updatedSubjectAssignments =
      await getTeacherAssignedSubjectsAndRombels(id);

    return NextResponse.json({
      success: true,
      data: updated
        ? {
            ...(typeof updated.toObject === "function"
              ? updated.toObject()
              : updated),
            subjectAssignments: updatedSubjectAssignments,
          }
        : updated,
    });
  } catch (err: unknown) {
    if (isHomeroomUniqueIndexError(err)) {
      return NextResponse.json(
        {
          success: false,
          message: "Guru tersebut sudah menjadi Wali Kelas di rombel aktif lain.",
        },
        { status: 409 }
      );
    }
    if (isMongoDuplicateKeyError(err)) {
      return NextResponse.json(
        {
          success: false,
          message: "Kode Guru, Email, atau username sudah digunakan oleh akun lain.",
        },
        { status: 409 }
      );
    }
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui data guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    const result = await deleteTeacherAndClasses(id);
    if (!result) {
      return NextResponse.json(
        { success: false, message: "Guru tidak ditemukan" },
        { status: 404 }
      );
    }

    const preservedNote =
      result.preservedHistoricalClassesCount > 0
        ? ` (${result.preservedHistoricalClassesCount} kelas dengan riwayat nilai/submisi siswa telah diarsipkan untuk menjaga integritas akademik)`
        : "";

    return NextResponse.json({
      success: true,
      message: `Akun guru ${result.teacherName} beserta ${result.deletedClassesCount} Kelas Mapel terkait berhasil dihapus${preservedNote}.`,
      data: result,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus data guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
