/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  ClassModel,
  User,
  Department,
} from "@/models";
import { inspectAndCleanOrphanedClasses } from "@/lib/teacher-class-cleanup";
import {
  ensureHomeroomIndexOrErrorResponse,
  isMongoDuplicateKeyError,
} from "@/lib/homeroom-index";
import {
  generateNextRombels,
  generateRombelName,
  MAX_BULK_ROMBEL_COUNT,
  MAX_ROMBEL_CAPACITY,
  MIN_BULK_ROMBEL_COUNT,
  MIN_ROMBEL_CAPACITY,
  normalizeGrade,
  type ExistingClassSummary,
} from "@/lib/bulk-rombel";

function isTransactionUnsupportedError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: number; codeName?: string; message?: string };
  const msg = String(e.message || "");
  return (
    e.code === 20 ||
    e.codeName === "IllegalOperation" ||
    msg.includes("Transaction numbers are only allowed on a replica set") ||
    msg.includes("does not support transactions") ||
    msg.includes("sessions are not supported")
  );
}

function formatDuplicateKeyMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : "";
  if (msg.includes("unique_active_homeroom_teacher") || msg.includes("homeroomTeacherId")) {
    return "Salah satu guru yang dipilih baru saja ditugaskan sebagai Wali Kelas di rombel aktif lain. Silakan muat ulang dan pilih guru lain.";
  }
  if (msg.includes("name")) {
    return "Salah satu nama rombel yang dihasilkan sudah terdaftar. Silakan muat ulang halaman.";
  }
  return "Terjadi konflik data duplikat saat menyimpan rombel.";
}

export async function GET(req: Request) {
  const { error } = await requireRole(["admin", "guru", "kurikulum", "kepsek"]);
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const grade = searchParams.get("grade");
    const departmentId = searchParams.get("departmentId");
    const search = searchParams.get("search");

    const query: Record<string, unknown> = { isActive: true };

    if (grade && grade !== "all") {
      query.grade = grade;
    }
    if (departmentId && departmentId !== "all") {
      query.departmentId = departmentId;
    }
    if (search) {
      query.name = { $regex: search, $options: "i" };
    }

    // TASK 2: Automatically inspect and clean up genuinely empty orphaned Mapel Classes
    // while preserving orphaned classes with meaningful records and separating them from
    // legacy classes that still have a valid assigned Guru.
    const orphanInspection = await inspectAndCleanOrphanedClasses();

    const [classes, allClassDocs] = await Promise.all([
      ClassModel.find(query)
        .populate("homeroomTeacherId", "name email nip degree")
        .populate("departmentId", "name code")
        .sort({ grade: 1, name: 1 })
        .lean(),
      ClassModel.find({})
        .select("_id name grade departmentId parallelNumber isActive homeroomTeacherId")
        .lean(),
    ]);

    const formatted = classes.map((c) => ({
      ...c,
      studentCount: Array.isArray(c.studentIds) ? c.studentIds.length : 0,
    }));

    const allClassSummaries: ExistingClassSummary[] = allClassDocs.map((c: any) => ({
      _id: String(c._id),
      name: c.name,
      grade: c.grade,
      departmentId: c.departmentId ? String(c.departmentId) : null,
      parallelNumber: c.parallelNumber,
      isActive: c.isActive !== false,
      homeroomTeacherId: c.homeroomTeacherId ? String(c.homeroomTeacherId) : null,
    }));

    return NextResponse.json({
      success: true,
      data: formatted,
      allClassSummaries,
      legacyCourseClasses: orphanInspection.validLegacyUnassignedClasses,
      orphanedCourseClasses: orphanInspection.orphanedClassesWithRecords,
      archivedCourseClasses: orphanInspection.archivedCourseClasses,
      removedEmptyOrphanClassNames:
        orphanInspection.removedEmptyOrphanClassNames,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memuat kelas";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

interface BulkRombelInputItem {
  parallelNumber?: number;
  name?: string;
  homeroomTeacherId?: string | null;
}

export async function POST(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const indexErrorResponse = await ensureHomeroomIndexOrErrorResponse();
    if (indexErrorResponse) return indexErrorResponse;

    const body = await req.json();
    const {
      grade,
      departmentId,
      jurusan,
      academicYear,
      maxCapacity,
      rombels,
      count,
      rombelCount,
    } = body as {
      grade?: string;
      departmentId?: string;
      jurusan?: string;
      academicYear?: string;
      maxCapacity?: number;
      rombels?: BulkRombelInputItem[];
      count?: number;
      rombelCount?: number;
    };

    // 1. Validate Tingkat (grade)
    const gradeEntry = normalizeGrade(String(grade || ""));
    if (!gradeEntry) {
      return NextResponse.json(
        { success: false, message: "Tingkat kelas wajib dipilih (10, 11, atau 12)" },
        { status: 400 }
      );
    }

    // 2. Validate Jurusan (department)
    let deptDoc: any = null;
    if (departmentId && mongoose.Types.ObjectId.isValid(String(departmentId))) {
      deptDoc = await Department.findById(departmentId).lean();
    } else if (jurusan || departmentId) {
      const codeQuery = String(jurusan || departmentId).trim().toUpperCase();
      deptDoc = await Department.findOne({
        $or: [{ code: codeQuery }, { name: { $regex: `^${codeQuery}$`, $options: "i" } }],
      }).lean();
    }

    if (!deptDoc || deptDoc.isActive === false) {
      return NextResponse.json(
        { success: false, message: "Jurusan yang valid wajib dipilih" },
        { status: 400 }
      );
    }

    // 3. Validate capacity
    const parsedCapacity =
      maxCapacity === undefined || maxCapacity === null ? 36 : Number(maxCapacity);
    if (
      !Number.isInteger(parsedCapacity) ||
      parsedCapacity < MIN_ROMBEL_CAPACITY ||
      parsedCapacity > MAX_ROMBEL_CAPACITY
    ) {
      return NextResponse.json(
        {
          success: false,
          message: `Kapasitas maksimal siswa harus bilangan bulat antara ${MIN_ROMBEL_CAPACITY} hingga ${MAX_ROMBEL_CAPACITY}`,
        },
        { status: 400 }
      );
    }

    // 4. Validate requested rombel count
    const requestedItems: BulkRombelInputItem[] | null = Array.isArray(rombels)
      ? rombels
      : null;
    const requestedCount = requestedItems
      ? requestedItems.length
      : Number(count ?? rombelCount ?? 0);

    if (
      !Number.isInteger(requestedCount) ||
      requestedCount < MIN_BULK_ROMBEL_COUNT ||
      requestedCount > MAX_BULK_ROMBEL_COUNT
    ) {
      return NextResponse.json(
        {
          success: false,
          message: `Jumlah rombel harus bilangan bulat antara ${MIN_BULK_ROMBEL_COUNT} hingga ${MAX_BULK_ROMBEL_COUNT}`,
        },
        { status: 400 }
      );
    }

    // 5. Inspect all existing rombels (active & archived) for name uniqueness and numbering
    const existingDocs = await ClassModel.find({})
      .select("_id name grade departmentId parallelNumber isActive homeroomTeacherId")
      .lean();

    const existingSummaries: ExistingClassSummary[] = existingDocs.map((c: any) => ({
      _id: String(c._id),
      name: c.name,
      grade: c.grade,
      departmentId: c.departmentId ? String(c.departmentId) : null,
      parallelNumber: c.parallelNumber,
      isActive: c.isActive !== false,
      homeroomTeacherId: c.homeroomTeacherId ? String(c.homeroomTeacherId) : null,
    }));

    const existingNameMap = new Map<string, ExistingClassSummary>();
    for (const c of existingSummaries) {
      existingNameMap.set(String(c.name || "").trim().toUpperCase(), c);
    }

    const defaultSlots = generateNextRombels({
      grade: gradeEntry.grade,
      departmentId: String(deptDoc._id),
      departmentCode: deptDoc.code,
      count: requestedCount,
      existingClasses: existingSummaries,
    });

    const preparedRombels: Array<{
      parallelNumber: number;
      name: string;
      homeroomTeacherId: string | null;
    }> = [];
    const batchNames = new Set<string>();
    const batchTeacherIds = new Set<string>();

    for (let i = 0; i < requestedCount; i++) {
      const inputItem = requestedItems ? requestedItems[i] : undefined;
      const parallelNum =
        inputItem?.parallelNumber !== undefined
          ? Number(inputItem.parallelNumber)
          : defaultSlots[i].parallelNumber;

      if (!Number.isInteger(parallelNum) || parallelNum < 1) {
        return NextResponse.json(
          {
            success: false,
            message: `Nomor paralel rombel ke-${i + 1} harus berupa bilangan bulat positif`,
          },
          { status: 400 }
        );
      }

      const generatedName = generateRombelName(
        gradeEntry.grade,
        deptDoc.code,
        parallelNum
      );

      if (
        inputItem?.name &&
        inputItem.name.trim().toUpperCase() !== generatedName.toUpperCase()
      ) {
        return NextResponse.json(
          {
            success: false,
            message: `Nama rombel "${inputItem.name}" tidak sesuai format standar "${generatedName}"`,
          },
          { status: 400 }
        );
      }

      const normalizedName = generatedName.toUpperCase();
      if (batchNames.has(normalizedName)) {
        return NextResponse.json(
          {
            success: false,
            message: `Terdapat duplikasi nama rombel "${generatedName}" dalam pengajuan`,
          },
          { status: 400 }
        );
      }
      batchNames.add(normalizedName);

      if (existingNameMap.has(normalizedName)) {
        return NextResponse.json(
          {
            success: false,
            message: `Rombel dengan nama "${generatedName}" sudah ada di sistem`,
          },
          { status: 409 }
        );
      }

      const rawTeacherId = inputItem?.homeroomTeacherId;
      const cleanTeacherId =
        typeof rawTeacherId === "string" && rawTeacherId.trim().length > 0
          ? rawTeacherId.trim()
          : null;

      if (cleanTeacherId) {
        if (!mongoose.Types.ObjectId.isValid(cleanTeacherId)) {
          return NextResponse.json(
            {
              success: false,
              message: `ID Wali Kelas untuk ${generatedName} tidak valid`,
            },
            { status: 400 }
          );
        }
        if (batchTeacherIds.has(cleanTeacherId)) {
          return NextResponse.json(
            {
              success: false,
              message:
                "Satu guru tidak boleh dipilih sebagai Wali Kelas untuk lebih dari satu rombel dalam satu batch",
            },
            { status: 400 }
          );
        }
        batchTeacherIds.add(cleanTeacherId);
      }

      preparedRombels.push({
        parallelNumber: parallelNum,
        name: generatedName,
        homeroomTeacherId: cleanTeacherId,
      });
    }

    // 6. Validate selected Guru accounts & global active Wali Kelas uniqueness
    const selectedTeacherIds = Array.from(batchTeacherIds);
    if (selectedTeacherIds.length > 0) {
      const teacherDocs = await User.find({
        _id: { $in: selectedTeacherIds },
      })
        .select("_id name role isActive")
        .lean();

      const teacherById = new Map<string, any>();
      for (const t of teacherDocs as any[]) {
        teacherById.set(String(t._id), t);
      }

      for (const tid of selectedTeacherIds) {
        const teacherDoc = teacherById.get(tid);
        if (!teacherDoc) {
          return NextResponse.json(
            { success: false, message: "Akun guru yang dipilih tidak ditemukan" },
            { status: 400 }
          );
        }
        if (teacherDoc.role !== "guru" || teacherDoc.isActive === false) {
          return NextResponse.json(
            {
              success: false,
              message: `Akun "${teacherDoc.name}" bukan guru aktif yang memenuhi syarat sebagai Wali Kelas`,
            },
            { status: 400 }
          );
        }
      }

      const activeConflict = await ClassModel.findOne({
        homeroomTeacherId: { $in: selectedTeacherIds },
        isActive: true,
      })
        .select("name homeroomTeacherId")
        .lean();

      if (activeConflict) {
        const conflictTeacher = teacherById.get(
          String((activeConflict as any).homeroomTeacherId)
        );
        const teacherLabel = conflictTeacher?.name || "Guru tersebut";
        return NextResponse.json(
          {
            success: false,
            message: `${teacherLabel} sudah menjadi Wali Kelas di ${(activeConflict as any).name}. Satu guru hanya dapat menjadi Wali Kelas untuk 1 rombel aktif.`,
          },
          { status: 409 }
        );
      }
    }

    const resolvedAcademicYear =
      typeof academicYear === "string" && academicYear.trim().length > 0
        ? academicYear.trim()
        : "2024/2025 - Genap";

    const docsToInsert = preparedRombels.map((item) => ({
      name: item.name,
      grade: gradeEntry.grade,
      departmentId: deptDoc._id,
      parallelNumber: item.parallelNumber,
      academicYear: resolvedAcademicYear,
      homeroomTeacherId: item.homeroomTeacherId
        ? new mongoose.Types.ObjectId(item.homeroomTeacherId)
        : undefined,
      maxCapacity: parsedCapacity,
      studentIds: [],
      isActive: true,
    }));

    let createdIds: mongoose.Types.ObjectId[] = [];

    // 7. Create all rombels atomically (MongoDB transaction if supported, otherwise compensating rollback)
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const inserted = await ClassModel.insertMany(docsToInsert, {
          session,
          ordered: true,
        });
        createdIds = inserted.map((doc) => doc._id);

        for (const doc of inserted) {
          if (doc.homeroomTeacherId) {
            await User.findByIdAndUpdate(
              doc.homeroomTeacherId,
              {
                isHomeroomTeacher: true,
                homeroomClassId: doc._id,
              },
              { session }
            );
          }
        }
      });
    } catch (txErr) {
      if (!isTransactionUnsupportedError(txErr)) {
        throw txErr;
      }

      // Fallback for standalone MongoDB without replica set: sequential insert + compensating rollback
      createdIds = [];
      const updatedTeachers: Array<{
        teacherId: string;
        prevIsHomeroom?: boolean;
        prevHomeroomClassId?: unknown;
      }> = [];

      try {
        for (const docPayload of docsToInsert) {
          const created = await ClassModel.create(docPayload);
          createdIds.push(created._id);

          if (created.homeroomTeacherId) {
            const tid = String(created.homeroomTeacherId);
            const prevUser = await User.findById(tid)
              .select("isHomeroomTeacher homeroomClassId")
              .lean();
            await User.findByIdAndUpdate(tid, {
              isHomeroomTeacher: true,
              homeroomClassId: created._id,
            });
            updatedTeachers.push({
              teacherId: tid,
              prevIsHomeroom: (prevUser as any)?.isHomeroomTeacher,
              prevHomeroomClassId: (prevUser as any)?.homeroomClassId,
            });
          }
        }
      } catch (fallbackErr) {
        if (createdIds.length > 0) {
          await ClassModel.deleteMany({ _id: { $in: createdIds } }).catch(() => {});
        }
        for (const prev of updatedTeachers) {
          await User.findByIdAndUpdate(prev.teacherId, {
            isHomeroomTeacher: Boolean(prev.prevIsHomeroom),
            ...(prev.prevHomeroomClassId
              ? { homeroomClassId: prev.prevHomeroomClassId }
              : { $unset: { homeroomClassId: 1 } }),
          }).catch(() => {});
        }
        throw fallbackErr;
      }
    } finally {
      await session.endSession();
    }

    const populated = await ClassModel.find({ _id: { $in: createdIds } })
      .populate("homeroomTeacherId", "name email nip degree")
      .populate("departmentId", "name code")
      .sort({ parallelNumber: 1, name: 1 })
      .lean();

    return NextResponse.json(
      {
        success: true,
        message: `${populated.length} rombel berhasil dibuat`,
        data: populated,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (isMongoDuplicateKeyError(err)) {
      return NextResponse.json(
        { success: false, message: formatDuplicateKeyMessage(err) },
        { status: 409 }
      );
    }
    const message = err instanceof Error ? err.message : "Gagal membuat kelas";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
