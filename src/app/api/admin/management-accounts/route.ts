import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import {
  generateInitialUsername,
  isActivationRole,
  isUsernameAvailableForRole,
  resolveAccountStatus,
  validateUsername,
} from "@/lib/activation";
import {
  ADMIN_MANAGEMENT_ALLOWED_ROLES,
  isAdminManagementRole,
} from "@/lib/account-management-guards";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { User } from "@/models";
import { ensureUserEmailIndex } from "@/models/User";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const role = searchParams.get("role");
    const search = searchParams.get("search");
    const status = searchParams.get("status");

    const andConditions: Record<string, unknown>[] = [
      { role: { $in: [...ADMIN_MANAGEMENT_ALLOWED_ROLES] } },
    ];

    if (role && role !== "all") {
      if (!isAdminManagementRole(role)) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Akses ke role tersebut tidak diizinkan melalui Manajemen Admin.",
          },
          { status: 403 }
        );
      }
      andConditions.push({ role });
    }

    if (status === "inactive" || status === "Non-Aktif") {
      andConditions.push({ isActive: false });
    } else if (status === "unactivated" || status === "Belum Diaktivasi") {
      andConditions.push({
        isActive: { $ne: false },
        role: "kurikulum",
        $or: [{ isActivated: false }, { mustChangePassword: true }],
      });
    } else if (status === "active" || status === "Aktif") {
      andConditions.push({
        isActive: { $ne: false },
        $nor: [
          {
            role: "kurikulum",
            $or: [{ isActivated: false }, { mustChangePassword: true }],
          },
        ],
      });
    }

    if (search) {
      andConditions.push({
        $or: [
          { name: { $regex: search, $options: "i" } },
          { email: { $regex: search, $options: "i" } },
          { loginUsername: { $regex: search, $options: "i" } },
          { nip: { $regex: search, $options: "i" } },
        ],
      });
    }

    const rawUsers = await User.find({ $and: andConditions })
      .select("-password")
      .sort({ createdAt: -1 })
      .lean();

    const users = rawUsers.map((u) => {
      const { accountStatus, accountStatusCode } = resolveAccountStatus(
        u as {
          role?: string;
          isActive?: boolean;
          isActivated?: boolean;
          mustChangePassword?: boolean;
        }
      );
      return {
        ...u,
        accountStatus,
        accountStatusCode,
      };
    });

    const [kurikulumCount, kepsekCount] = await Promise.all([
      User.countDocuments({ role: "kurikulum" }),
      User.countDocuments({ role: "kepsek" }),
    ]);

    return NextResponse.json({
      success: true,
      data: users,
      counts: {
        all: kurikulumCount + kepsekCount,
        kurikulum: kurikulumCount,
        kepsek: kepsekCount,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat akun manajemen";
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
      email,
      loginUsername,
      username,
      password,
      role,
      nip,
      phone,
      tahunBergabung,
    } = body;

    const rawEmail =
      email !== undefined && email !== null
        ? String(email).trim().toLowerCase()
        : "";

    if (!name || !role || !rawEmail) {
      return NextResponse.json(
        {
          success: false,
          message: "Nama, email, dan role wajib diisi",
        },
        { status: 400 }
      );
    }

    if (!isAdminManagementRole(role)) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Role tidak diizinkan. Manajemen Admin hanya dapat membuat akun Kurikulum atau Kepsek.",
        },
        { status: 403 }
      );
    }

    if (!EMAIL_REGEX.test(rawEmail)) {
      return NextResponse.json(
        { success: false, message: "Format email tidak valid" },
        { status: 400 }
      );
    }

    const existing = await User.findOne({ email: rawEmail });
    if (existing) {
      return NextResponse.json(
        { success: false, message: "Email sudah digunakan" },
        { status: 400 }
      );
    }

    if (nip && String(nip).trim()) {
      const existingNip = await User.findOne({ nip: String(nip).trim() });
      if (existingNip) {
        return NextResponse.json(
          {
            success: false,
            message: `NIP ${String(nip).trim()} sudah terdaftar`,
          },
          { status: 400 }
        );
      }
    }

    let resolvedUsername: string | undefined;
    const needsActivation = isActivationRole(role);

    if (needsActivation) {
      const rawRequestedUsername =
        loginUsername !== undefined ? loginUsername : username;

      if (
        typeof rawRequestedUsername === "string" &&
        rawRequestedUsername.trim().length > 0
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
          role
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
        resolvedUsername = validation.username;
      } else {
        resolvedUsername = await generateInitialUsername({
          email: rawEmail,
          name: String(name).trim(),
          nip: nip ? String(nip).trim() : undefined,
          role,
        });
      }
    }

    const hashedPassword = await bcrypt.hash(password || "password123", 10);
    const parsedTahunBergabung = tahunBergabung
      ? String(tahunBergabung).trim()
      : new Date().getFullYear().toString();
    const parsedJoinYear =
      parseInt(parsedTahunBergabung, 10) || new Date().getFullYear();

    const user = await User.create({
      name: String(name).trim(),
      email: rawEmail,
      password: hashedPassword,
      role,
      loginUsername: resolvedUsername,
      isActivated: !needsActivation,
      mustChangePassword: needsActivation,
      activatedAt: null,
      nip: nip ? String(nip).trim() : undefined,
      phone: phone ? String(phone).trim() : undefined,
      tahunBergabung: parsedTahunBergabung,
      joinYear: parsedJoinYear,
      isActive: true,
    });

    const userObj = user.toObject() as unknown as Record<string, unknown>;
    delete userObj.password;
    const { accountStatus, accountStatusCode } = resolveAccountStatus({
      role: user.role,
      isActive: user.isActive,
      isActivated: user.isActivated,
      mustChangePassword: user.mustChangePassword,
    });
    userObj.accountStatus = accountStatus;
    userObj.accountStatusCode = accountStatusCode;

    return NextResponse.json({ success: true, data: userObj }, { status: 201 });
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
      err instanceof Error ? err.message : "Gagal membuat akun manajemen";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
