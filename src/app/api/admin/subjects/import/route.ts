import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  validateSubjectImportData,
  type ExistingDepartmentRef,
  type ExistingSubjectRef,
  type ExistingTeacherByKodeRef,
  type SubjectImportRawRow,
  type SubjectImportRefJurusanRow,
} from "@/lib/subject-import";
import { AcademicAssignment, Department, Subject, User } from "@/models";

export async function POST(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();

    const body = await req.json();
    const { rows, refJurusanRows, mode } = body as {
      rows: SubjectImportRawRow[];
      refJurusanRows?: SubjectImportRefJurusanRow[];
      mode: "validate" | "commit";
    };

    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Data baris mata pelajaran tidak boleh kosong",
        },
        { status: 400 }
      );
    }

    const [allSubjects, allDepartments, allTeachers, activeAssignments] =
      await Promise.all([
        Subject.find({})
          .select("_id name code isActive")
          .lean() as unknown as Promise<
          Array<{
            _id: mongoose.Types.ObjectId;
            name: string;
            code: string;
            isActive?: boolean;
          }>
        >,
        Department.find({ isActive: true })
          .select("_id name code")
          .lean() as unknown as Promise<
          Array<{
            _id: mongoose.Types.ObjectId;
            name: string;
            code: string;
          }>
        >,
        User.find({
          role: "guru",
          isActive: true,
          kodeGuru: { $exists: true, $nin: [null, ""] },
        })
          .select("_id name degree kodeGuru subjects")
          .lean() as unknown as Promise<
          Array<{
            _id: mongoose.Types.ObjectId;
            name: string;
            degree?: string;
            kodeGuru?: string;
            subjects?: mongoose.Types.ObjectId[];
          }>
        >,
        AcademicAssignment.find({ isActive: true })
          .select("teacherId subjectId")
          .lean() as unknown as Promise<
          Array<{
            teacherId: mongoose.Types.ObjectId;
            subjectId: mongoose.Types.ObjectId;
          }>
        >,
      ]);

    const activeSubjectIdSet = new Set(
      allSubjects
        .filter((s) => s.isActive !== false)
        .map((s) => String(s._id))
    );

    const existingSubjectsByCode = new Map<string, ExistingSubjectRef>();
    for (const s of allSubjects) {
      const codeKey = String(s.code || "").trim().toUpperCase();
      if (codeKey) {
        existingSubjectsByCode.set(codeKey, {
          id: String(s._id),
          code: codeKey,
          name: s.name,
        });
      }
    }

    const departmentsByCode = new Map<string, ExistingDepartmentRef>();
    for (const d of allDepartments) {
      const codeKey = String(d.code || "").trim().toUpperCase();
      if (codeKey) {
        departmentsByCode.set(codeKey, {
          id: String(d._id),
          code: codeKey,
          name: d.name,
        });
      }
    }

    // Build active subject set per teacher (matching getTeacherActiveDistinctSubjectIds)
    const aaSubjectsByTeacherId = new Map<string, Set<string>>();
    for (const aa of activeAssignments) {
      if (!aa.teacherId || !aa.subjectId) continue;
      const sid = String(aa.subjectId);
      if (!activeSubjectIdSet.has(sid)) continue;
      const tid = String(aa.teacherId);
      if (!aaSubjectsByTeacherId.has(tid)) {
        aaSubjectsByTeacherId.set(tid, new Set());
      }
      aaSubjectsByTeacherId.get(tid)!.add(sid);
    }

    const teachersByKodeGuru = new Map<string, ExistingTeacherByKodeRef>();
    const duplicateKodeGuruInDb = new Set<string>();

    for (const t of allTeachers) {
      const kode = String(t.kodeGuru || "").trim();
      if (!kode) continue;

      if (teachersByKodeGuru.has(kode)) {
        duplicateKodeGuruInDb.add(kode);
        continue;
      }

      const tid = String(t._id);
      const distinctSubjects = new Set<string>(
        aaSubjectsByTeacherId.get(tid) || []
      );
      if (Array.isArray(t.subjects)) {
        for (const sid of t.subjects) {
          const sStr = String(sid);
          if (activeSubjectIdSet.has(sStr)) {
            distinctSubjects.add(sStr);
          }
        }
      }

      teachersByKodeGuru.set(kode, {
        id: tid,
        name: t.name,
        degree: t.degree || null,
        kodeGuru: kode,
        activeSubjectIds: Array.from(distinctSubjects),
      });
    }

    const validation = validateSubjectImportData({
      rows,
      refJurusanRows,
      context: {
        existingSubjectsByCode,
        departmentsByCode,
        teachersByKodeGuru,
        duplicateKodeGuruInDb,
      },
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
          message: `Impor dibatalkan: masih terdapat ${validation.invalidRows} baris mapel tidak valid${
            validation.refJurusanInvalid > 0
              ? ` dan ${validation.refJurusanInvalid} kode referensi jurusan tidak valid`
              : ""
          }. Perbaiki data sebelum mengonfirmasi impor.`,
          data: validation,
        },
        { status: 400 }
      );
    }

    const createdSubjectIds: mongoose.Types.ObjectId[] = [];
    let importedSubjectsCount = 0;
    let createdAssociationsCount = 0;

    try {
      for (const row of validation.rows) {
        const teacherObjIds = row.resolvedTeachers.map(
          (t) => new mongoose.Types.ObjectId(t.id)
        );

        const createdSubject = await Subject.create({
          name: row.nama,
          code: row.kode,
          category: row.category || "Umum",
          departmentId:
            row.category === "Khusus Jurusan" && row.departmentId
              ? new mongoose.Types.ObjectId(row.departmentId)
              : undefined,
          applicableGrades: row.applicableGrades,
          grade:
            row.applicableGrades.length === 3
              ? "Semua"
              : row.applicableGrades.join(","),
          teacherIds: teacherObjIds,
          isActive: true,
        });

        createdSubjectIds.push(createdSubject._id);

        if (teacherObjIds.length > 0) {
          await User.updateMany(
            { _id: { $in: teacherObjIds } },
            { $addToSet: { subjects: createdSubject._id } }
          );
          createdAssociationsCount += teacherObjIds.length;
        }

        importedSubjectsCount++;
      }
    } catch (commitErr) {
      // Rollback any created subjects & teacher links to prevent orphaned/partial records
      if (createdSubjectIds.length > 0) {
        await Promise.all([
          User.updateMany(
            { subjects: { $in: createdSubjectIds } },
            { $pull: { subjects: { $in: createdSubjectIds } } }
          ),
          Subject.deleteMany({ _id: { $in: createdSubjectIds } }),
        ]).catch(() => {});
      }
      throw commitErr;
    }

    return NextResponse.json({
      success: true,
      message: `Impor mata pelajaran berhasil: ${importedSubjectsCount} mata pelajaran ditambahkan dan ${createdAssociationsCount} asosiasi guru pengampu dibuat.`,
      data: {
        importedSubjectsCount,
        createdAssociationsCount,
        skippedOrRejectedCount: 0,
        errors: [],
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
            "Impor dibatalkan karena kode mata pelajaran sudah terdaftar di database. Tidak ada data yang disimpan.",
        },
        { status: 409 }
      );
    }

    const message =
      err instanceof Error
        ? err.message
        : "Gagal memproses impor mata pelajaran";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
