import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  AcademicYear,
  User,
  ClassModel,
  Department,
  CourseClass,
  StudentEnrollment,
} from "@/models";
import {
  cleanStudentIdentifier,
  isValidStudentNameCapitalization,
  NIS_EXACT_REGEX,
  NISN_EXACT_REGEX,
  normalizeStudentGender,
  normalizeStudentGrade,
  parseDMYDateStrict,
} from "@/lib/student-import-validation";

export interface ImportRowPayload {
  index?: number;
  name?: string;
  nis?: string;
  nisn?: string;
  kelas?: string;
  jurusan?: string;
  rombel?: string | number;
  kelamin?: string;
  tempatLahir?: string;
  tanggalLahir?: string;
}

const FIELD_NAMES_ID: Record<string, string> = {
  name: "namasiswa",
  nis: "nis",
  nisn: "nisn",
  kelas: "kelas",
  jurusan: "jurusan",
  rombel: "rombel",
  kelamin: "kelamin",
  tempatLahir: "tempatlahir",
  tanggalLahir: "tanggallahir",
};

export async function POST(req: Request) {
  const { session, error } = await requireRole("admin");
  if (error || !session) return error;

  try {
    await connectDB();
    const body = await req.json();
    const {
      rows,
      mode,
      academicYearId,
      confirmExistingUpdates,
    } = body as {
      rows: ImportRowPayload[];
      mode: "validate" | "commit";
      academicYearId?: string;
      confirmExistingUpdates?: boolean;
    };

    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json(
        { success: false, message: "Data baris siswa tidak boleh kosong" },
        { status: 400 }
      );
    }

    const targetAcademicYear = academicYearId
      ? await AcademicYear.findById(academicYearId).lean<{
          _id: unknown;
          name: string;
          semester: "Ganjil" | "Genap";
          isActive: boolean;
        } | null>()
      : await AcademicYear.findOne({ isActive: true }).lean<{
          _id: unknown;
          name: string;
          semester: "Ganjil" | "Genap";
          isActive: boolean;
        } | null>();

    if (!targetAcademicYear) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Tahun ajaran tujuan wajib dipilih atau belum ada tahun ajaran aktif.",
        },
        { status: 400 }
      );
    }

    const targetYearLabel = `${targetAcademicYear.name} - ${targetAcademicYear.semester}`;

    // Pre-fetch all classes, departments, and existing student identifiers
    const [allClasses, allDepartments, existingStudents] = await Promise.all([
      ClassModel.find({ isActive: true }).select("_id name grade departmentId parallelNumber"),
      Department.find({ isActive: true }).select("_id code name"),
      User.find({ role: "siswa" }).select("_id name nis nisn classId angkatan").lean(),
    ]);

    const classById = new Map<string, string>(
      allClasses.map((c) => [String(c._id), c.name])
    );
    const existingByNis = new Map<string, (typeof existingStudents)[number]>();
    const existingByNisn = new Map<string, (typeof existingStudents)[number]>();
    for (const st of existingStudents) {
      if (st.nis) existingByNis.set(String(st.nis).trim(), st);
      if (st.nisn) existingByNisn.set(String(st.nisn).trim(), st);
    }

    const existingStudentIds = existingStudents.map((s) => s._id);
    const existingEnrollments = await StudentEnrollment.find({
      academicYearId: targetAcademicYear._id,
      studentId: { $in: existingStudentIds },
    })
      .select("studentId classId")
      .lean();
    const enrollmentByStudentId = new Map<string, { classId: unknown }>(
      existingEnrollments.map((e) => [String(e.studentId), { classId: e.classId }])
    );

    const classMap = new Map(allClasses.map((c) => [c.name.toUpperCase().trim(), c]));
    const deptMap = new Map<string, typeof allDepartments[0]>();
    for (const d of allDepartments) {
      deptMap.set(d.code.toUpperCase().trim(), d);
      deptMap.set(d.name.toUpperCase().trim(), d);
    }

    const validatedRows = [];
    const seenNisMap = new Map<string, string>();
    const seenNisnMap = new Map<string, string>();

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowIndex = typeof row.index === "number" ? row.index : i + 1;
      const errors: string[] = [];
      const fieldErrors: Record<string, string> = {};

      const cleanName = row.name?.toString().trim() || "";
      const cleanNis = cleanStudentIdentifier(row.nis);
      const cleanNisn = cleanStudentIdentifier(row.nisn);

      const rawKelas = row.kelas?.toString().trim() || "";
      const normalizedKelas = normalizeStudentGrade(rawKelas);
      const cleanJurusan = row.jurusan?.toString().trim().toUpperCase() || "";
      const cleanRombel = row.rombel?.toString().trim() || "";
      const rawKelamin = row.kelamin?.toString().trim() || "";
      const normalizedKelamin = normalizeStudentGender(rawKelamin);
      const cleanTempatLahir = row.tempatLahir?.toString().trim() || "";
      const cleanTanggalLahir = row.tanggalLahir?.toString().trim() || "";

      // 1. Nama Lengkap (required + strict capitalization)
      if (!cleanName) {
        errors.push("Nama siswa wajib diisi");
        fieldErrors.name = "Nama siswa wajib diisi";
      } else if (!isValidStudentNameCapitalization(cleanName)) {
        errors.push(
          "Format kapitalisasi nama tidak valid: setiap kata harus diawali huruf kapital diikuti huruf kecil (contoh: Maulana Rizky)"
        );
        fieldErrors.name = "Kapitalisasi nama tidak valid";
      }

      // 2. NIS (exact 9 digits)
      if (!cleanNis) {
        errors.push("NIS wajib diisi");
        fieldErrors.nis = "NIS wajib diisi";
      } else if (!NIS_EXACT_REGEX.test(cleanNis)) {
        errors.push("NIS harus terdiri dari tepat 9 digit angka.");
        fieldErrors.nis = "NIS harus tepat 9 digit";
      } else if (seenNisMap.has(cleanNis)) {
        const priorName = seenNisMap.get(cleanNis)!;
        const studentLabel = cleanName || `Baris ${rowIndex}`;
        const msg = `Siswa: "${priorName}" dengan "${studentLabel}" memiliki nis yang sama! Akun "${studentLabel}" gagal diunggah.`;
        errors.push(msg);
        fieldErrors.nis = "NIS duplikat";
      } else {
        seenNisMap.set(cleanNis, cleanName || `Baris ${rowIndex}`);
      }

      // 3. NISN (exact 10 digits)
      if (!cleanNisn) {
        errors.push("NISN wajib diisi");
        fieldErrors.nisn = "NISN wajib diisi";
      } else if (!NISN_EXACT_REGEX.test(cleanNisn)) {
        errors.push("NISN harus terdiri dari tepat 10 digit angka.");
        fieldErrors.nisn = "NISN harus tepat 10 digit";
      } else if (seenNisnMap.has(cleanNisn)) {
        const priorName = seenNisnMap.get(cleanNisn)!;
        const studentLabel = cleanName || `Baris ${rowIndex}`;
        const msg = `Siswa: "${priorName}" dengan "${studentLabel}" memiliki nisn yang sama! Akun "${studentLabel}" gagal diunggah.`;
        errors.push(msg);
        fieldErrors.nisn = "NISN duplikat";
      } else {
        seenNisnMap.set(cleanNisn, cleanName || `Baris ${rowIndex}`);
      }

      // 4. Kelas (X, XI, XII)
      if (!rawKelas) {
        errors.push("Kelas wajib diisi");
        fieldErrors.kelas = "Kelas wajib diisi";
      } else if (!normalizedKelas) {
        errors.push("Kelas harus salah satu dari X, XI, atau XII");
        fieldErrors.kelas = "Harus X, XI, atau XII";
      }

      // 5. Jurusan
      let matchedDept = null;
      if (!cleanJurusan) {
        errors.push("Jurusan wajib diisi");
        fieldErrors.jurusan = "Jurusan wajib diisi";
      } else {
        matchedDept = deptMap.get(cleanJurusan);
        if (!matchedDept) {
          errors.push(`Jurusan "${cleanJurusan}" tidak terdaftar`);
          fieldErrors.jurusan = "Jurusan tidak ditemukan";
        }
      }

      // 6. Rombel
      const rombelNum = parseInt(cleanRombel, 10);
      if (!cleanRombel) {
        errors.push("Rombel wajib diisi");
        fieldErrors.rombel = "Rombel wajib diisi";
      } else if (isNaN(rombelNum) || rombelNum < 1) {
        errors.push("Rombel harus berupa angka (misal: 1, 2)");
        fieldErrors.rombel = "Harus berupa angka";
      }

      // 7. Jenis Kelamin
      if (!rawKelamin) {
        errors.push("Jenis kelamin wajib diisi");
        fieldErrors.kelamin = "Jenis kelamin wajib diisi";
      } else if (!normalizedKelamin) {
        errors.push("Jenis kelamin harus Laki-laki atau Perempuan");
        fieldErrors.kelamin = "Harus Laki-laki / Perempuan";
      }

      // 8. Tempat Lahir
      if (!cleanTempatLahir) {
        errors.push("Tempat lahir wajib diisi");
        fieldErrors.tempatLahir = "Tempat lahir wajib diisi";
      } else if (/\d/.test(cleanTempatLahir)) {
        errors.push("Tempat lahir tidak boleh mengandung angka, harus berupa teks nama kota/daerah");
        fieldErrors.tempatLahir = "Tidak boleh angka";
      }

      // 9. Tanggal Lahir (day-month-year)
      const parsedDate = parseDMYDateStrict(cleanTanggalLahir);
      if (!cleanTanggalLahir) {
        errors.push("Tanggal lahir wajib diisi");
        fieldErrors.tanggalLahir = "Tanggal lahir wajib diisi";
      } else if (!parsedDate) {
        errors.push("Format tanggal lahir harus DD/MM/YYYY (contoh: 29/02/2000)");
        fieldErrors.tanggalLahir = "Format harus DD/MM/YYYY";
      }

      // Class matching if all class components are present
      let matchedClass = null;
      if (normalizedKelas && matchedDept && !isNaN(rombelNum)) {
        const fullClassName = `${normalizedKelas} ${matchedDept.code} ${rombelNum}`.toUpperCase();
        matchedClass = classMap.get(fullClassName);
        if (!matchedClass) {
          errors.push(
            `Rombel "${normalizedKelas} ${matchedDept.code} ${rombelNum}" tidak ditemukan. Pastikan rombel sudah tersedia di Manajemen Kelas.`
          );
          fieldErrors.rombel = "Rombel tidak terdaftar";
        }
      }

      // Existing student & identity conflict checks
      const userByNis = cleanNis ? existingByNis.get(cleanNis) : undefined;
      const userByNisn = cleanNisn ? existingByNisn.get(cleanNisn) : undefined;
      let matchedExistingUser = userByNis || userByNisn || null;

      if (
        userByNis &&
        userByNisn &&
        String(userByNis._id) !== String(userByNisn._id)
      ) {
        errors.push(
          `Konflik identitas: NIS ${cleanNis} (${userByNis.name}) dan NISN ${cleanNisn} (${userByNisn.name}) terdaftar pada dua akun siswa berbeda.`
        );
        fieldErrors.nis = "Konflik NIS/NISN";
        fieldErrors.nisn = "Konflik NIS/NISN";
        matchedExistingUser = null;
      } else if (
        matchedExistingUser &&
        cleanName &&
        matchedExistingUser.name.trim().toLowerCase() !== cleanName.toLowerCase()
      ) {
        errors.push(
          `Konflik nama akun: NIS/NISN cocok dengan siswa "${matchedExistingUser.name}" di sistem, berbeda dengan "${cleanName}".`
        );
        fieldErrors.name = "Nama tidak cocok dengan akun terdaftar";
      }

      const existingEnrollment = matchedExistingUser
        ? enrollmentByStudentId.get(String(matchedExistingUser._id))
        : undefined;
      const existingEnrollmentClassName = existingEnrollment
        ? classById.get(String(existingEnrollment.classId)) || "Rombel Lain"
        : null;

      const isValid = errors.length === 0;

      validatedRows.push({
        index: rowIndex,
        name: cleanName,
        nis: cleanNis,
        nisn: cleanNisn,
        kelas: normalizedKelas || rawKelas,
        jurusan: cleanJurusan,
        rombel: cleanRombel,
        kelamin: normalizedKelamin || rawKelamin,
        tempatLahir: cleanTempatLahir,
        tanggalLahir: cleanTanggalLahir,
        parsedBirthDate: parsedDate ? parsedDate.toISOString() : undefined,
        classId: matchedClass ? matchedClass._id : undefined,
        departmentId: matchedDept ? matchedDept._id : undefined,
        isExistingStudent: Boolean(matchedExistingUser),
        hasExistingEnrollmentInTargetYear: Boolean(existingEnrollment),
        existingEnrollmentClassName,
        status: isValid ? "VALID" : "ERROR",
        isValid,
        errors,
        fieldErrors,
      });
    }

    if (mode === "validate") {
      const validCount = validatedRows.filter((r) => r.isValid).length;
      const errorCount = validatedRows.filter((r) => !r.isValid).length;
      const existingStudentCount = validatedRows.filter(
        (r) => r.isExistingStudent
      ).length;
      const conflictingEnrollmentCount = validatedRows.filter(
        (r) => r.hasExistingEnrollmentInTargetYear
      ).length;

      return NextResponse.json({
        success: true,
        data: {
          totalRows: validatedRows.length,
          validCount,
          errorCount,
          existingStudentCount,
          newStudentCount: validatedRows.length - existingStudentCount,
          conflictingEnrollmentCount,
          targetAcademicYear: {
            _id: String(targetAcademicYear._id),
            name: targetAcademicYear.name,
            semester: targetAcademicYear.semester,
            label: targetYearLabel,
            isActive: targetAcademicYear.isActive,
          },
          rows: validatedRows,
          validDepartments: allDepartments.map((d) => ({
            code: d.code,
            name: d.name,
          })),
        },
      });
    }

    // Commit mode: strictly forbid importing if any rows are invalid
    const invalidRows = validatedRows.filter((r) => !r.isValid);
    if (invalidRows.length > 0) {
      const validCount = validatedRows.filter((r) => r.isValid).length;
      const errorCount = invalidRows.length;
      const firstInvalid = invalidRows[0];
      const dupError = firstInvalid.errors.find((e) => e.startsWith("Siswa: "));
      if (dupError) {
        return NextResponse.json(
          {
            success: false,
            message: dupError,
            data: {
              rows: validatedRows,
              validCount,
              errorCount,
            },
          },
          { status: 400 }
        );
      }
      const errFields = Object.keys(firstInvalid.fieldErrors || {});
      const rawField = errFields[0] || "data";
      const fieldDisplay = FIELD_NAMES_ID[rawField] || rawField.toLowerCase();
      const studentName = firstInvalid.name || `Baris ${firstInvalid.index}`;
      return NextResponse.json(
        {
          success: false,
          message: `Tidak dapat mengimpor data: Data "${studentName}" bagian "${fieldDisplay}" invalid! Masih terdapat ${invalidRows.length} data berstatus ERROR.`,
          data: {
            rows: validatedRows,
            validCount,
            errorCount,
          },
        },
        { status: 400 }
      );
    }

    const validRowsToCommit = validatedRows;
    if (validRowsToCommit.length === 0) {
      return NextResponse.json(
        { success: false, message: "Tidak ada data siswa yang dapat disimpan" },
        { status: 400 }
      );
    }

    const hasConflictingEnrollments = validRowsToCommit.some(
      (r) => r.hasExistingEnrollmentInTargetYear
    );
    if (hasConflictingEnrollments && !confirmExistingUpdates) {
      return NextResponse.json(
        {
          success: false,
          code: "CONFIRM_EXISTING_ENROLLMENTS",
          message:
            "Sebagian siswa sudah memiliki penempatan pada tahun ajaran tujuan. Konfirmasi pembaruan penempatan diperlukan untuk melanjutkan.",
        },
        { status: 409 }
      );
    }

    const defaultPassword = await bcrypt.hash("password123", 10);
    const createdUsers = [];

    for (const item of validRowsToCommit) {
      const studentEmail = `${item.nisn || item.nis}@siswa.smk.sch.id`;
      const finalClassId = item.classId;
      const gradeNum = (
        item.kelas === "X" ? "10" : item.kelas === "XI" ? "11" : "12"
      ) as "10" | "11" | "12";

      const cleanNisToSave = (item.nis || "").toString().trim();
      const cleanNisnToSave = (item.nisn || "").toString().trim();

      const existingUser = await User.findOne({
        role: "siswa",
        $or: [
          ...(cleanNisToSave ? [{ nis: cleanNisToSave }] : []),
          ...(cleanNisnToSave ? [{ nisn: cleanNisnToSave }] : []),
          { email: studentEmail },
        ],
      });

      let committedUser;
      if (existingUser) {
        if (targetAcademicYear.isActive) {
          if (
            existingUser.classId &&
            existingUser.classId.toString() !== finalClassId?.toString()
          ) {
            await ClassModel.findByIdAndUpdate(existingUser.classId, {
              $pull: { studentIds: existingUser._id },
            });
          }
          existingUser.grade = gradeNum;
          existingUser.departmentId = item.departmentId;
          existingUser.classId = finalClassId;
          existingUser.academicYear = targetYearLabel;
        }
        if (!existingUser.angkatan) {
          existingUser.angkatan = targetAcademicYear.name;
        }
        existingUser.name = item.name;
        existingUser.gender =
          item.kelamin === "Perempuan" ? "Perempuan" : "Laki-laki";
        existingUser.birthPlace = item.tempatLahir;
        if (item.parsedBirthDate)
          existingUser.birthDate = new Date(item.parsedBirthDate);
        existingUser.isActive = true;
        if (cleanNisToSave) existingUser.nis = cleanNisToSave;
        if (cleanNisnToSave) existingUser.nisn = cleanNisnToSave;
        await existingUser.save();
        committedUser = existingUser;
      } else {
        committedUser = await User.create({
          name: item.name,
          email: studentEmail,
          password: defaultPassword,
          role: "siswa",
          nis: cleanNisToSave,
          nisn: cleanNisnToSave,
          gender: item.kelamin === "Perempuan" ? "Perempuan" : "Laki-laki",
          birthPlace: item.tempatLahir,
          birthDate: item.parsedBirthDate
            ? new Date(item.parsedBirthDate)
            : undefined,
          grade: gradeNum,
          departmentId: item.departmentId,
          classId: targetAcademicYear.isActive ? finalClassId : undefined,
          academicYear: targetYearLabel,
          angkatan: targetAcademicYear.name,
          academicStatus: "Aktif",
          tahunBergabung: new Date().getFullYear().toString(),
          joinYear: new Date().getFullYear(),
          isActive: true,
        });
      }

      if (finalClassId) {
        await StudentEnrollment.findOneAndUpdate(
          {
            studentId: committedUser._id,
            academicYearId: targetAcademicYear._id,
          },
          {
            $set: {
              academicYear: targetYearLabel,
              grade: gradeNum,
              departmentId: item.departmentId,
              classId: finalClassId,
              status: "Aktif",
              enrollmentType: "impor",
              createdBy: session.id,
            },
          },
          { upsert: true, new: true }
        );

        if (targetAcademicYear.isActive) {
          await ClassModel.findByIdAndUpdate(finalClassId, {
            $addToSet: { studentIds: committedUser._id },
          });
          await CourseClass.updateMany(
            {
              isActive: true,
              isArchived: { $ne: true },
              enrollmentMethod: "rombel",
              academicYear: targetYearLabel,
              $or: [
                { classRombelId: finalClassId },
                { assignedRombelIds: finalClassId },
              ],
            },
            { $addToSet: { studentIds: committedUser._id } }
          );
        }
      }

      createdUsers.push(committedUser);
    }

    return NextResponse.json({
      success: true,
      message: `Berhasil mengimpor ${createdUsers.length} siswa untuk Tahun Ajaran ${targetYearLabel}`,
      data: {
        importedCount: createdUsers.length,
        targetAcademicYear: targetYearLabel,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal memproses impor siswa";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
