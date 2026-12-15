import mongoose, { Schema, models, model } from "mongoose";
import type { Role } from "@/types";

export interface IUser {
  name: string;
  email?: string;
  password: string;
  role: Role;
  // Siswa specific
  nis?: string;
  nisn?: string;
  gender?: "Laki-laki" | "Perempuan";
  birthPlace?: string;
  birthDate?: Date;
  address?: string;
  grade?: string;
  departmentId?: mongoose.Types.ObjectId;
  classId?: mongoose.Types.ObjectId;
  academicYear?: string;
  angkatan?: string;
  academicStatus?: "Aktif" | "Lulus" | "Pindah" | "Nonaktif";
  graduatedAt?: Date | null;
  
  // Guru specific
  kodeGuru?: string;
  nip?: string;
  degree?: string;
  lastEducation?: string;
  photoUrl?: string;
  subjects?: mongoose.Types.ObjectId[];
  joinDate?: Date;
  isHomeroomTeacher?: boolean;
  homeroomClassId?: mongoose.Types.ObjectId;

  // Umum / Staff
  phone?: string;
  tahunBergabung?: string;
  joinYear?: number;
  loginUsername?: string;
  isActivated?: boolean;
  mustChangePassword?: boolean;
  activatedAt?: Date | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: function (this: unknown) {
        const ctx = this as {
          role?: string;
          getQuery?: () => Record<string, unknown>;
          getUpdate?: () => Record<string, unknown>;
        };
        const role =
          typeof ctx?.getQuery === "function"
            ? ((ctx.getUpdate?.()?.$set as Record<string, unknown> | undefined)
                ?.role ??
              ctx.getUpdate?.()?.role ??
              ctx.getQuery?.()?.role)
            : ctx?.role;
        return role !== "siswa";
      },
      lowercase: true,
      trim: true,
      validate: {
        validator: function (v: string | null | undefined) {
          if (v === undefined || v === null || v === "") {
            return true;
          }
          return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
        },
        message: "Format email tidak valid",
      },
    },
    password: { type: String, required: true },
    role: {
      type: String,
      enum: ["admin", "guru", "kurikulum", "kepsek", "siswa"],
      required: true,
    },
    // Siswa fields
    nis: { type: String, trim: true, index: true },
    nisn: { type: String, trim: true, index: true },
    gender: { type: String, enum: ["Laki-laki", "Perempuan"] },
    birthPlace: { type: String, trim: true },
    birthDate: { type: Date },
    address: { type: String, trim: true },
    grade: { type: String, enum: ["10", "11", "12"] },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department" },
    classId: { type: Schema.Types.ObjectId, ref: "Class" },
    academicYear: { type: String, trim: true },
    angkatan: { type: String, trim: true },
    academicStatus: {
      type: String,
      enum: ["Aktif", "Lulus", "Pindah", "Nonaktif"],
      default: "Aktif",
    },
    graduatedAt: { type: Date, default: null },

    // Guru fields
    kodeGuru: {
      type: String,
      trim: true,
      validate: {
        validator: function (v: string | null | undefined) {
          if (v === undefined || v === null || v === "") {
            return true;
          }
          return /^\d{2}$/.test(v);
        },
        message: "Kode Guru harus terdiri dari tepat 2 digit angka (contoh: 04, 88)",
      },
    },
    nip: { type: String, trim: true, index: true },
    degree: { type: String, trim: true },
    lastEducation: {
      type: String,
      enum: ["D3", "S1 / Sarjana", "S2 / Magister", "S3 / Doktoral", "Lainnya"],
    },
    photoUrl: { type: String, trim: true },
    subjects: [{ type: Schema.Types.ObjectId, ref: "Subject" }],
    joinDate: { type: Date },
    isHomeroomTeacher: { type: Boolean, default: false },
    homeroomClassId: { type: Schema.Types.ObjectId, ref: "Class" },

    // Umum
    phone: { type: String, trim: true },
    tahunBergabung: { type: String, trim: true },
    joinYear: { type: Number },
    loginUsername: { type: String, trim: true, lowercase: true },
    isActivated: { type: Boolean, default: true },
    mustChangePassword: { type: Boolean, default: false },
    activatedAt: { type: Date },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

UserSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: {
      email: { $type: "string", $gt: "" },
    },
  }
);

UserSchema.index(
  { role: 1, loginUsername: 1 },
  {
    unique: true,
    partialFilterExpression: {
      loginUsername: { $type: "string" },
    },
  }
);

UserSchema.index(
  { kodeGuru: 1 },
  {
    unique: true,
    partialFilterExpression: {
      kodeGuru: { $type: "string", $gt: "" },
    },
  }
);

export const User = models.User || model<IUser>("User", UserSchema);

let emailIndexReadyPromise: Promise<void> | null = null;

/**
 * Safely ensures the `email_1` index on `users` uses a partial unique filter
 * (`email: { $type: "string", $gt: "" }`) so multiple Siswa accounts without an
 * email never trigger E11000 duplicate-key errors while preserving uniqueness
 * for all populated emails across every role. Does not modify any documents.
 */
export async function ensureUserEmailIndex(): Promise<void> {
  if (!emailIndexReadyPromise) {
    emailIndexReadyPromise = (async () => {
      try {
        const collection = User.collection;
        const indexes = await collection.indexes();
        const emailIdx = indexes.find(
          (idx) =>
            idx.name === "email_1" ||
            (idx.key &&
              Object.keys(idx.key).length === 1 &&
              idx.key.email === 1)
        );

        const hasPartialFilter = Boolean(
          emailIdx?.partialFilterExpression &&
            (emailIdx.partialFilterExpression as Record<string, unknown>).email
        );

        if (emailIdx && !hasPartialFilter) {
          await collection.dropIndex(emailIdx.name || "email_1");
        }

        if (!emailIdx || !hasPartialFilter) {
          await collection.createIndex(
            { email: 1 },
            {
              name: "email_1",
              unique: true,
              partialFilterExpression: {
                email: { $type: "string", $gt: "" },
              },
            }
          );
        }
      } catch (err) {
        // Reset cache so a transient error can retry on next call
        emailIndexReadyPromise = null;
        throw err;
      }
    })();
  }
  return emailIndexReadyPromise;
}

let kodeGuruIndexReadyPromise: Promise<void> | null = null;

/**
 * Safely ensures the `kodeGuru_1` index on `users` uses a partial unique filter
 * (`kodeGuru: { $type: "string", $gt: "" }`) so existing teachers without a code
 * and non-guru roles never trigger E11000 duplicate-key errors while enforcing
 * database-level uniqueness for all populated Kode Guru values.
 */
export async function ensureUserKodeGuruIndex(): Promise<void> {
  if (!kodeGuruIndexReadyPromise) {
    kodeGuruIndexReadyPromise = (async () => {
      try {
        const collection = User.collection;
        const indexes = await collection.indexes();
        const kodeIdx = indexes.find(
          (idx) =>
            idx.name === "kodeGuru_1" ||
            (idx.key &&
              Object.keys(idx.key).length === 1 &&
              idx.key.kodeGuru === 1)
        );

        const hasPartialFilter = Boolean(
          kodeIdx?.partialFilterExpression &&
            (kodeIdx.partialFilterExpression as Record<string, unknown>).kodeGuru
        );

        if (kodeIdx && !hasPartialFilter) {
          await collection.dropIndex(kodeIdx.name || "kodeGuru_1");
        }

        if (!kodeIdx || !hasPartialFilter) {
          await collection.createIndex(
            { kodeGuru: 1 },
            {
              name: "kodeGuru_1",
              unique: true,
              partialFilterExpression: {
                kodeGuru: { $type: "string", $gt: "" },
              },
            }
          );
        }
      } catch (err) {
        kodeGuruIndexReadyPromise = null;
        throw err;
      }
    })();
  }
  return kodeGuruIndexReadyPromise;
}
