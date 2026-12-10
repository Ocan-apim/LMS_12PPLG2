import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { generateInitialUsername } from "@/lib/activation";
import {
  normalizeNip,
  normalizeTextKey,
  validateTeacherImportRows,
  type ExistingRombelContext,
  type ExistingSubjectContext,
  type ExistingTeacherContext,
  type TeacherImportRawRow,
} from "@/lib/admin-excel";
import { ClassModel, Subject, User, ensureUserKodeGuruIndex } from "@/models";

async function generateUniqueTeacherEmail(
  loginUsername: string,
  nip: string
): Promise<string> {
  const baseLocal =
    loginUsername.replace(/[^a-z0-9._-]/gi, "").toLowerCase() ||
    `guru.${nip.replace(/[^a-z0-9]/gi, "").toLowerCase() || Date.now()}`;
  let candidate = `${baseLocal}@guru.learnix.sch.id`;
  let counter = 1;
  while (await User.exists({ email: candidate })) {
    counter++;
    candidate = `${baseLocal}${counter}@guru.learnix.sch.id`;
  }
  return candidate;
}

export async function POST(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();

    const body = await req.json();
    const { rows, mode } = body as {
      rows: TeacherImportRawRow[];
      mode: "validate" | "commit";
    };

    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json(
        { success: false, message: "Data baris guru tidak boleh kosong" },
        { status: 400 }
      );
    }

    const [allSubjects, allRombels, existingNipUsers] = await Promise.all([
      Subject.find({ isActive: true })
        .select("_id name code")
        .lean() as unknown as Promise<
        Array<{ _id: mongoose.Types.ObjectId; name: string; code?: string }>
      >,
      ClassModel.find({ isActive: true })
        .populate("homeroomTeacherId", "name")
        .select("_id name homeroomTeacherId")
        .lean() as unknown as Promise<
        Array<{
          _id: mongoose.Types.ObjectId;
          name: string;
          homeroomTeacherId?: { _id: mongoose.Types.ObjectId; name?: string } | null;
        }>
      >,
      User.find({
        $or: [
          { nip: { $exists: true, $nin: [null, ""] } },
          { kodeGuru: { $exists: true, $nin: [null, ""] } },
        ],
      })
        .populate("homeroomClassId", "name")
        .select("_id name kodeGuru nip role subjects homeroomClassId")
        .lean() as unknown as Promise<
        Array<{
          _id: mongoose.Types.ObjectId;
          name: string;
          kodeGuru?: string;
          nip?: string;
          role: string;
          subjects?: mongoose.Types.ObjectId[];
          homeroomClassId?: { _id: mongoose.Types.ObjectId; name?: string } | null;
        }>
      >,
    ]);

    const activeWalasByTeacherId = new Map<
      string,
      { id: string; name: string }
    >();
    const rombelContexts: ExistingRombelContext[] = allRombels.map((r) => {
      const walasId = r.homeroomTeacherId?._id
        ? String(r.homeroomTeacherId._id)
        : null;
      const walasName = r.homeroomTeacherId?.name || null;
      if (walasId) {
        activeWalasByTeacherId.set(walasId, {
          id: String(r._id),
          name: r.name,
        });
      }
      return {
        id: String(r._id),
        name: r.name,
        homeroomTeacherId: walasId,
        homeroomTeacherName: walasName,
      };
    });

    const subjectContexts: ExistingSubjectContext[] = allSubjects.map((s) => ({
      id: String(s._id),
      name: s.name,
      code: s.code || "",
    }));

    const existingUsersByNip = new Map<string, ExistingTeacherContext>();
    const existingUsersByKodeGuru = new Map<string, ExistingTeacherContext>();
    for (const u of existingNipUsers) {
      const uid = String(u._id);
      const classWalas = activeWalasByTeacherId.get(uid);
      const ctx: ExistingTeacherContext = {
        id: uid,
        name: u.name,
        kodeGuru: u.kodeGuru || null,
        nip: normalizeNip(u.nip),
        role: u.role,
        subjectIds: Array.isArray(u.subjects)
          ? u.subjects.map((sid) => String(sid))
          : [],
        homeroomClassId:
          classWalas?.id ||
          (u.homeroomClassId?._id ? String(u.homeroomClassId._id) : null),
        homeroomClassName:
          classWalas?.name || u.homeroomClassId?.name || null,
      };
      const normalized = normalizeTextKey(normalizeNip(u.nip));
      if (normalized) {
        existingUsersByNip.set(normalized, ctx);
      }
      if (u.kodeGuru && u.kodeGuru.trim()) {
        existingUsersByKodeGuru.set(u.kodeGuru.trim(), ctx);
      }
    }

    const validation = validateTeacherImportRows(rows, {
      existingUsersByNip,
      existingUsersByKodeGuru,
      subjects: subjectContexts,
      rombels: rombelContexts,
    });

    if (mode !== "commit") {
      return NextResponse.json({
        success: true,
        data: validation,
      });
    }

    if (!validation.canCommit) {
      return NextResponse.json(
        {
          success: false,
          message: `Impor dibatalkan: masih terdapat ${validation.invalidRows} baris yang tidak valid. Perbaiki data sebelum mengonfirmasi impor.`,
          data: validation,
        },
        { status: 400 }
      );
    }

    await ensureUserKodeGuruIndex();

    const defaultPasswordHash = await bcrypt.hash("password123", 10);
    const now = new Date();
    const currentYear = now.getFullYear();

    let createdCount = 0;
    let updatedCount = 0;
    let totalSubjectsLinked = 0;
    let totalWaliKelasAssigned = 0;

    for (const group of validation.groups) {
      const newSubjectObjectIds = group.newSubjectIds.map(
        (id) => new mongoose.Types.ObjectId(id)
      );

      if (group.action === "create") {
        const loginUsername = await generateInitialUsername({
          name: group.namaGuru,
          nip: group.nip,
          role: "guru",
        });
        const email = await generateUniqueTeacherEmail(
          loginUsername,
          group.nip
        );

        const createdTeacher = await User.create({
          name: group.namaGuru,
          email,
          password: defaultPasswordHash,
          role: "guru",
          loginUsername,
          isActivated: false,
          mustChangePassword: true,
          activatedAt: null,
          kodeGuru: group.kodeGuru,
          nip: group.nip,
          subjects: newSubjectObjectIds,
          joinDate: now,
          tahunBergabung: String(currentYear),
          joinYear: currentYear,
          isHomeroomTeacher: Boolean(
            group.waliKelasAction === "assign" && group.waliKelasId
          ),
          homeroomClassId:
            group.waliKelasAction === "assign" && group.waliKelasId
              ? new mongoose.Types.ObjectId(group.waliKelasId)
              : undefined,
          isActive: true,
        });

        if (newSubjectObjectIds.length > 0) {
          await Subject.updateMany(
            { _id: { $in: newSubjectObjectIds } },
            { $addToSet: { teacherIds: createdTeacher._id } }
          );
          totalSubjectsLinked += newSubjectObjectIds.length;
        }

        if (group.waliKelasAction === "assign" && group.waliKelasId) {
          await ClassModel.findByIdAndUpdate(group.waliKelasId, {
            homeroomTeacherId: createdTeacher._id,
          });
          totalWaliKelasAssigned++;
        }

        createdCount++;
      } else if (group.action === "update" && group.existingTeacherId) {
        const teacherObjId = new mongoose.Types.ObjectId(
          group.existingTeacherId
        );
        const updateOps: Record<string, unknown> = {};

        if (newSubjectObjectIds.length > 0) {
          updateOps.$addToSet = {
            subjects: { $each: newSubjectObjectIds },
          };
        }

        const setOps: Record<string, unknown> = {};
        if (group.kodeGuru && !existingUsersByKodeGuru.has(group.kodeGuru)) {
          const existingByNip = existingUsersByNip.get(normalizeTextKey(group.nip));
          if (!existingByNip?.kodeGuru) {
            setOps.kodeGuru = group.kodeGuru;
          }
        }
        if (group.waliKelasAction === "assign" && group.waliKelasId) {
          setOps.isHomeroomTeacher = true;
          setOps.homeroomClassId = new mongoose.Types.ObjectId(group.waliKelasId);
        }
        if (Object.keys(setOps).length > 0) {
          updateOps.$set = setOps;
        }

        if (Object.keys(updateOps).length > 0) {
          await User.findByIdAndUpdate(teacherObjId, updateOps);
        }

        if (newSubjectObjectIds.length > 0) {
          await Subject.updateMany(
            { _id: { $in: newSubjectObjectIds } },
            { $addToSet: { teacherIds: teacherObjId } }
          );
          totalSubjectsLinked += newSubjectObjectIds.length;
        }

        if (group.waliKelasAction === "assign" && group.waliKelasId) {
          await ClassModel.findByIdAndUpdate(group.waliKelasId, {
            homeroomTeacherId: teacherObjId,
          });
          totalWaliKelasAssigned++;
        }

        updatedCount++;
      }
    }

    return NextResponse.json({
      success: true,
      message: `Impor guru berhasil: ${createdCount} akun guru baru, ${updatedCount} pembaruan guru, ${totalSubjectsLinked} penugasan mapel baru.`,
      data: {
        createdCount,
        updatedCount,
        totalTeachersProcessed: createdCount + updatedCount,
        totalSubjectsLinked,
        totalWaliKelasAssigned,
        validation,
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
          message:
            "Impor dibatalkan karena konflik keunikan Kode Guru, NIP, atau email di database.",
        },
        { status: 409 }
      );
    }
    const message =
      err instanceof Error ? err.message : "Gagal memproses impor guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
