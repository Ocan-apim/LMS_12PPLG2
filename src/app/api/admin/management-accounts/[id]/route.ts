import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import {
  isActivationRole,
  isUsernameAvailableForRole,
  resolveAccountStatus,
  validateUsername,
} from "@/lib/activation";
import {
  isAdminManagementRole,
  isProtectedAdminRole,
} from "@/lib/account-management-guards";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { User } from "@/models";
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

    const user = (await User.findById(id).select("-password").lean()) as {
      _id?: unknown;
      role?: string;
      isActive?: boolean;
      isActivated?: boolean;
      mustChangePassword?: boolean;
    } | null;

    if (!user) {
      return NextResponse.json(
        { success: false, message: "Akun tidak ditemukan" },
        { status: 404 }
      );
    }

    if (!isAdminManagementRole(user.role)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Akun dengan role tersebut tidak dapat diakses melalui Manajemen Admin.",
        },
        { status: 403 }
      );
    }

    const { accountStatus, accountStatusCode } = resolveAccountStatus(user);

    return NextResponse.json({
      success: true,
      data: {
        ...user,
        accountStatus,
        accountStatusCode,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  const { error, session } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();
    await ensureUserEmailIndex();
    const body = await req.json();

    const currentUser = await User.findById(id);
    if (!currentUser) {
      return NextResponse.json(
        { success: false, message: "Akun tidak ditemukan" },
        { status: 404 }
      );
    }

    if (isProtectedAdminRole(currentUser.role)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Akun Admin dilindungi dan tidak dapat diubah melalui Manajemen Admin.",
        },
        { status: 403 }
      );
    }

    if (!isAdminManagementRole(currentUser.role)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Akun Guru dan Siswa tidak dapat dikelola melalui Manajemen Admin.",
        },
        { status: 403 }
      );
    }

    const {
      name,
      email,
      loginUsername,
      username,
      role,
      isActive,
      password,
      nip,
      phone,
      isActivated,
      mustChangePassword,
      requireActivation,
    } = body;

    if (role !== undefined && !isAdminManagementRole(role)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Tidak diizinkan mengubah role menjadi Admin, Guru, atau Siswa melalui Manajemen Admin.",
        },
        { status: 403 }
      );
    }

    if (session?.id === id && isActive === false) {
      return NextResponse.json(
        {
          success: false,
          message: "Anda tidak dapat menonaktifkan akun sendiri",
        },
        { status: 400 }
      );
    }

    const targetRole = role || currentUser.role;
    const updateData: Record<string, unknown> = {};

    if (name) updateData.name = String(name).trim();

    if (Object.prototype.hasOwnProperty.call(body, "email") && email !== undefined) {
      if (typeof email !== "string" || email.trim() === "") {
        return NextResponse.json(
          { success: false, message: "Email wajib diisi untuk peran ini" },
          { status: 400 }
        );
      }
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
          { success: false, message: "Email sudah digunakan" },
          { status: 400 }
        );
      }
      updateData.email = normalizedEmail;
    }

    if (role) updateData.role = role;
    if (isActive !== undefined) updateData.isActive = isActive;
    if (nip !== undefined) updateData.nip = nip ? String(nip).trim() : undefined;
    if (phone !== undefined)
      updateData.phone = phone ? String(phone).trim() : undefined;

    const rawRequestedUsername =
      loginUsername !== undefined ? loginUsername : username;
    if (
      isActivationRole(targetRole) &&
      typeof rawRequestedUsername === "string" &&
      rawRequestedUsername.trim().length > 0 &&
      rawRequestedUsername.trim().toLowerCase() !==
        (currentUser.loginUsername || "").toLowerCase()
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
        targetRole,
        id
      );
      if (!available) {
        return NextResponse.json(
          {
            success: false,
            message: "Username sudah digunakan oleh akun Kurikulum lain",
          },
          { status: 400 }
        );
      }
      updateData.loginUsername = validation.username;
    }

    if (password && typeof password === "string" && password.trim()) {
      updateData.password = await bcrypt.hash(password.trim(), 10);
      if (
        isActivationRole(targetRole) &&
        (requireActivation === true || mustChangePassword === true)
      ) {
        updateData.isActivated = false;
        updateData.mustChangePassword = true;
      }
    }

    if (typeof isActivated === "boolean") {
      updateData.isActivated = isActivated;
      if (isActivated) {
        updateData.mustChangePassword = false;
      }
    }
    if (typeof mustChangePassword === "boolean") {
      updateData.mustChangePassword = mustChangePassword;
    }

    const updated = await User.findByIdAndUpdate(
      id,
      { $set: updateData },
      { new: true }
    )
      .select("-password")
      .lean();

    if (!updated) {
      return NextResponse.json(
        { success: false, message: "Akun tidak ditemukan" },
        { status: 404 }
      );
    }

    const { accountStatus, accountStatusCode } = resolveAccountStatus(
      updated as {
        role?: string;
        isActive?: boolean;
        isActivated?: boolean;
        mustChangePassword?: boolean;
      }
    );

    return NextResponse.json({
      success: true,
      data: {
        ...updated,
        accountStatus,
        accountStatusCode,
      },
    });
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
          message: "Email, NIP, atau username sudah digunakan",
        },
        { status: 400 }
      );
    }
    const message =
      err instanceof Error ? err.message : "Gagal memperbarui akun";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PUT(req: Request, context: RouteContext) {
  return PATCH(req, context);
}

export async function DELETE(_req: Request, context: RouteContext) {
  const { error, session } = await requireRole("admin");
  if (error) return error;

  try {
    const { id } = await context.params;
    await connectDB();

    if (session?.id === id) {
      return NextResponse.json(
        { success: false, message: "Anda tidak dapat menghapus akun sendiri" },
        { status: 400 }
      );
    }

    const targetUser = (await User.findById(id)
      .select("_id role name")
      .lean()) as { _id?: unknown; role?: string; name?: string } | null;

    if (!targetUser) {
      return NextResponse.json(
        { success: false, message: "Akun tidak ditemukan" },
        { status: 404 }
      );
    }

    if (isProtectedAdminRole(targetUser.role)) {
      return NextResponse.json(
        {
          success: false,
          message: "Akun Admin dilindungi dan tidak dapat dihapus.",
        },
        { status: 403 }
      );
    }

    if (!isAdminManagementRole(targetUser.role)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Akun Guru dan Siswa tidak dapat dihapus melalui Manajemen Admin.",
        },
        { status: 403 }
      );
    }

    // Safe non-cascading deletion: removes only the User record, preserving all academic data
    await User.findByIdAndDelete(id);

    return NextResponse.json({
      success: true,
      message: `Akun ${targetUser.role === "kepsek" ? "Kepsek" : "Kurikulum"} (${targetUser.name || ""}) berhasil dihapus.`,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal menghapus akun";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
