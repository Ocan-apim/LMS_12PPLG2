/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  AcademicYear,
  ClassModel,
  CourseClass,
  StudentEnrollment,
  User,
} from "@/models";
import {
  formatAcademicYearLabel,
  parseParallelNumber,
  resolveDestinationClassroom,
  validatePromotionEntry,
  type PromotionActionType,
  type RombelLookupItem,
} from "@/lib/academic-year-pure";

export async function POST(req: NextRequest) {
  const { session, error } = await requireRole("admin");
  if (error || !session) return error;

  try {
    await connectDB();
    const body = await req.json();
    const { sourceYearId, targetYearId, entries, deactivateAccountOnGraduation } =
      body as {
        sourceYearId?: string;
        targetYearId?: string;
        deactivateAccountOnGraduation?: boolean;
        entries?: Array<{
          studentId: string;
          action: PromotionActionType;
          targetClassId?: string;
          notes?: string;
        }>;
      };

    if (!sourceYearId || !targetYearId || !Array.isArray(entries) || entries.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Tahun ajaran asal, tahun ajaran tujuan, dan daftar siswa wajib dipilih.",
        },
        { status: 400 }
      );
    }

    if (sourceYearId === targetYearId) {
      return NextResponse.json(
        {
          success: false,
          message: "Tahun ajaran asal dan tujuan tidak boleh sama.",
        },
        { status: 400 }
      );
    }

    const [sourceYear, targetYear, allClasses] = await Promise.all([
      AcademicYear.findById(sourceYearId).lean<any>(),
      AcademicYear.findById(targetYearId).lean<any>(),
      ClassModel.find({ isActive: true })
        .populate("departmentId", "code name")
        .select("_id name grade departmentId parallelNumber")
        .lean<any[]>(),
    ]);

    if (!sourceYear || !targetYear) {
      return NextResponse.json(
        { success: false, message: "Tahun ajaran tidak ditemukan." },
        { status: 404 }
      );
    }

    const classById = new Map<string, any>(
      allClasses.map((c) => [String(c._id), c])
    );

    const rombelLookupList: RombelLookupItem[] = allClasses.map((c) => ({
      _id: String(c._id),
      name: c.name,
      grade: c.grade,
      departmentId: c.departmentId?._id
        ? String(c.departmentId._id)
        : c.departmentId
          ? String(c.departmentId)
          : "",
      departmentCode: c.departmentId?.code || "",
      parallelNumber: parseParallelNumber(c.name, c.parallelNumber),
    }));

    const studentIds = entries.map((e) => e.studentId);
    const [students, sourceEnrollments] = await Promise.all([
      User.find({ _id: { $in: studentIds }, role: "siswa" })
        .select("_id name grade departmentId classId academicYear angkatan")
        .lean<any[]>(),
      StudentEnrollment.find({
        academicYearId: sourceYear._id,
        studentId: { $in: studentIds },
      }).lean<any[]>(),
    ]);

    const studentById = new Map<string, any>(
      students.map((s) => [String(s._id), s])
    );
    const sourceEnrollByStudent = new Map<string, any>(
      sourceEnrollments.map((e) => [String(e.studentId), e])
    );

    const sourceLabel = formatAcademicYearLabel(sourceYear);
    const targetLabel = formatAcademicYearLabel(targetYear);

    // Authoritatively resolve & validate all entries before any write
    const resolvedEntries: Array<{
      studentId: string;
      action: PromotionActionType;
      notes?: string;
      resolvedTargetClassId: string | null;
    }> = [];

    for (const entry of entries) {
      const st = studentById.get(String(entry.studentId));
      if (!st) {
        return NextResponse.json(
          {
            success: false,
            message: `Siswa dengan ID ${entry.studentId} tidak ditemukan.`,
          },
          { status: 400 }
        );
      }
      const srcEnroll = sourceEnrollByStudent.get(String(entry.studentId));
      const srcClassId = srcEnroll?.classId
        ? String(srcEnroll.classId)
        : st.classId
          ? String(st.classId)
          : "";
      const srcClass = srcClassId ? classById.get(srcClassId) : null;

      const srcGrade = (srcEnroll?.grade ||
        srcClass?.grade ||
        st.grade ||
        "10") as "10" | "11" | "12";
      const srcDeptId = srcEnroll?.departmentId
        ? String(srcEnroll.departmentId)
        : srcClass?.departmentId?._id
          ? String(srcClass.departmentId._id)
          : srcClass?.departmentId
            ? String(srcClass.departmentId)
            : st.departmentId
              ? String(st.departmentId)
              : "";
      const srcDeptCode = srcClass?.departmentId?.code || "";
      const srcClassName = srcClass?.name || "";
      const srcParallel = parseParallelNumber(
        srcClassName,
        srcClass?.parallelNumber
      );

      let resolvedTargetClassId: string | null = null;
      let expectedClassName: string | null = null;

      if (entry.action === "naik_kelas") {
        const dest = resolveDestinationClassroom({
          sourceGrade: srcGrade,
          sourceClassName: srcClassName,
          sourceDepartmentId: srcDeptId,
          sourceDepartmentCode: srcDeptCode,
          sourceParallelNumber: srcParallel,
          rombels: rombelLookupList,
        });
        expectedClassName = dest.expectedClassName;
        resolvedTargetClassId = dest.destinationRombel
          ? dest.destinationRombel._id
          : null;

        if (srcGrade !== "12" && !resolvedTargetClassId) {
          return NextResponse.json(
            {
              success: false,
              message: `Kelas tujuan "${expectedClassName || "kelas berikutnya"}" untuk siswa "${st.name}" (${srcClassName || "-"}) tidak ditemukan atau belum dikonfigurasi. Pastikan struktur rombel tujuan sudah tersedia.`,
            },
            { status: 400 }
          );
        }
      }

      const check = validatePromotionEntry({
        action: entry.action,
        sourceGrade: srcGrade,
        targetClassId: resolvedTargetClassId,
        expectedClassName,
      });
      if (!check.valid) {
        return NextResponse.json(
          {
            success: false,
            message: `${st.name}: ${check.message}`,
          },
          { status: 400 }
        );
      }

      resolvedEntries.push({
        studentId: String(entry.studentId),
        action: entry.action,
        notes: entry.notes,
        resolvedTargetClassId,
      });
    }

    let promotedCount = 0;
    let graduatedCount = 0;
    let transferredOutCount = 0;

    const executeWrites = async (dbSession?: mongoose.ClientSession) => {
      const sOpt = dbSession ? { session: dbSession } : {};
      for (const entry of resolvedEntries) {
        const st = studentById.get(entry.studentId)!;
        let srcEnroll = sourceEnrollByStudent.get(entry.studentId);

        // Preserve baseline source enrollment if missing (non-destructive backfill)
        if (!srcEnroll && st.classId) {
          const srcClass = classById.get(String(st.classId));
          if (srcClass) {
            const [created] = await StudentEnrollment.create(
              [
                {
                  studentId: st._id,
                  academicYearId: sourceYear._id,
                  academicYear: sourceLabel,
                  grade: (st.grade || srcClass.grade || "10") as
                    | "10"
                    | "11"
                    | "12",
                  departmentId:
                    st.departmentId ||
                    srcClass.departmentId?._id ||
                    srcClass.departmentId,
                  classId: srcClass._id,
                  status: "Aktif",
                  enrollmentType: "awal",
                  createdBy: session.id,
                },
              ],
              sOpt
            );
            srcEnroll = created;
          }
        }

        if (entry.action === "lulus" || entry.action === "pindah_keluar") {
          const finalStatus = entry.action === "lulus" ? "Lulus" : "Pindah";
          if (srcEnroll) {
            await StudentEnrollment.findByIdAndUpdate(
              srcEnroll._id,
              {
                $set: { status: finalStatus, notes: entry.notes || undefined },
              },
              sOpt
            );
          }
          const userUpdate: Record<string, unknown> = {
            academicStatus: finalStatus,
          };
          if (entry.action === "lulus") {
            userUpdate.graduatedAt = new Date();
            if (deactivateAccountOnGraduation) {
              userUpdate.isActive = false;
            }
            graduatedCount++;
          } else {
            if (deactivateAccountOnGraduation) {
              userUpdate.isActive = false;
            }
            transferredOutCount++;
          }
          await User.findByIdAndUpdate(st._id, { $set: userUpdate }, sOpt);
          continue;
        }

        const tgtClass = classById.get(String(entry.resolvedTargetClassId))!;
        const tgtDeptId = tgtClass.departmentId?._id || tgtClass.departmentId;

        if (srcEnroll) {
          await StudentEnrollment.findByIdAndUpdate(
            srcEnroll._id,
            { $set: { status: "Naik Kelas" } },
            sOpt
          );
        }

        await StudentEnrollment.findOneAndUpdate(
          {
            studentId: st._id,
            academicYearId: targetYear._id,
          },
          {
            $set: {
              academicYear: targetLabel,
              grade: tgtClass.grade,
              departmentId: tgtDeptId,
              classId: tgtClass._id,
              status: "Aktif",
              enrollmentType: "naik_kelas",
              previousEnrollmentId: srcEnroll?._id || null,
              notes: entry.notes || undefined,
              createdBy: new mongoose.Types.ObjectId(session.id),
            },
          },
          { upsert: true, new: true, ...sOpt }
        );

        if (!st.angkatan) {
          await User.findByIdAndUpdate(
            st._id,
            { $set: { angkatan: sourceYear.name } },
            sOpt
          );
        }

        // ONLY update User.classId & active ClassModel.studentIds if targetYear is active!
        if (targetYear.isActive) {
          if (st.classId && String(st.classId) !== String(tgtClass._id)) {
            await ClassModel.findByIdAndUpdate(
              st.classId,
              { $pull: { studentIds: st._id } },
              sOpt
            );
          }
          await User.findByIdAndUpdate(
            st._id,
            {
              $set: {
                grade: tgtClass.grade,
                departmentId: tgtDeptId,
                classId: tgtClass._id,
                academicYear: targetLabel,
                academicStatus: "Aktif",
              },
            },
            sOpt
          );
          await ClassModel.findByIdAndUpdate(
            tgtClass._id,
            { $addToSet: { studentIds: st._id } },
            sOpt
          );
          await CourseClass.updateMany(
            {
              isActive: true,
              isArchived: { $ne: true },
              enrollmentMethod: "rombel",
              academicYear: targetLabel,
              $or: [
                { classRombelId: tgtClass._id },
                { assignedRombelIds: tgtClass._id },
              ],
            },
            { $addToSet: { studentIds: st._id } },
            sOpt
          );
        }

        promotedCount++;
      }
    };

    const dbSession = await mongoose.startSession();
    try {
      try {
        await dbSession.withTransaction(async () => {
          await executeWrites(dbSession);
        });
      } catch (txErr: any) {
        const msg = String(txErr?.message || "");
        if (
          msg.includes("Transaction numbers are only allowed on a replica set") ||
          msg.includes("replica set")
        ) {
          promotedCount = 0;
          graduatedCount = 0;
          transferredOutCount = 0;
          await executeWrites(undefined);
        } else {
          throw txErr;
        }
      }
    } finally {
      await dbSession.endSession();
    }

    return NextResponse.json({
      success: true,
      message: `Proses selesai: ${promotedCount} siswa ditempatkan ke ${targetLabel}, ${graduatedCount} siswa diluluskan, ${transferredOutCount} siswa pindah.`,
      data: {
        promotedCount,
        graduatedCount,
        transferredOutCount,
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memproses kenaikan kelas";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
