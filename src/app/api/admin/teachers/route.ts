import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import {
  generateInitialUsername,
  isUsernameAvailableForRole,
  validateUsername,
} from "@/lib/activation";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import { User, ClassModel, AcademicAssignment, ensureUserKodeGuruIndex } from "@/models";
import { checkSubjectRombelMajorCompatibility } from "@/lib/teacher-subject-assignments";
import { validateKodeGuru } from "@/lib/kode-guru";

export async function GET(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search");
    const subjectId = searchParams.get("subjectId");
    const departmentId = searchParams.get("departmentId");
    const joinYear = searchParams.get("joinYear");
    const isHomeroom = searchParams.get("isHomeroom");
    const sort = searchParams.get("sort") || "name";

    const query: Record<string, unknown> = {
      role: "guru",
      isActive: true,
    };

    if (subjectId && subjectId !== "all") {
      query.subjects = subjectId;
    }
    if (departmentId && departmentId !== "all") {
      query.departmentId = departmentId;
    }
    if (joinYear && joinYear !== "all") {
      const y = parseInt(joinYear, 10);
      if (!isNaN(y)) {
        query.joinDate = {
          $gte: new Date(y, 0, 1),
          $lte: new Date(y, 11, 31, 23, 59, 59, 999),
        };
      }
    }
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { kodeGuru: { $regex: search, $options: "i" } },
        { nip: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { loginUsername: { $regex: search, $options: "i" } },
      ];
    }

    const sortOption: Record<string, 1 | -1> =
      sort === "nip"
        ? { nip: 1 }
        : sort === "name_desc"
          ? { name: -1 }
          : { name: 1 };

    const [teachers, activeClasses, allAssignments] = await Promise.all([
      User.find(query)
        .populate({
          path: "subjects",
          select: "name code category departmentId",
          populate: { path: "departmentId", select: "name code" },
        })
        .populate("homeroomClassId", "name grade")
        .sort(sortOption)
        .select("-password")
        .lean(),
      ClassModel.find({ isActive: true, homeroomTeacherId: { $ne: null } })
        .select("_id name grade homeroomTeacherId")
        .lean(),
      AcademicAssignment.find({ isActive: true })
        .populate({
          path: "subjectId",
          select: "name code category departmentId",
          populate: { path: "departmentId", select: "name code" },
        })
        .populate({
          path: "classId",
          select: "name grade departmentId isActive",
          populate: { path: "departmentId", select: "name code" },
        })
        .lean(),
    ]);

    const walasClassMap = new Map<
      string,
      { _id: string; name: string; grade: string }
    >();
    for (const c of activeClasses as any[]) {
      if (c.homeroomTeacherId) {
        walasClassMap.set(String(c.homeroomTeacherId), {
          _id: String(c._id),
          name: c.name,
          grade: c.grade,
        });
      }
    }

    const assignmentsByTeacherId = new Map<string, any[]>();
    for (const aa of allAssignments as any[]) {
      if (!aa.teacherId || !aa.subjectId || !aa.classId) continue;
      if (aa.classId.isActive === false) continue;
      const tid = String(aa.teacherId);
      if (!assignmentsByTeacherId.has(tid)) {
        assignmentsByTeacherId.set(tid, []);
      }
      assignmentsByTeacherId.get(tid)!.push(aa);
    }

    let formattedTeachers = (teachers as any[]).map((t) => {
      const assignedClass =
        walasClassMap.get(String(t._id)) || t.homeroomClassId;
      const teacherAAs = assignmentsByTeacherId.get(String(t._id)) || [];

      const subjectMap = new Map<
        string,
        {
          subjectId: string;
          subject: any;
          rombels: Array<{ _id: string; name: string; grade: string; departmentId?: any }>;
        }
      >();

      for (const s of t.subjects || []) {
        if (s && s._id) {
          subjectMap.set(String(s._id), {
            subjectId: String(s._id),
            subject: s,
            rombels: [],
          });
        }
      }

      for (const aa of teacherAAs) {
        const sid = String(aa.subjectId._id);
        if (!subjectMap.has(sid)) {
          subjectMap.set(sid, {
            subjectId: sid,
            subject: aa.subjectId,
            rombels: [],
          });
        }
        const entry = subjectMap.get(sid)!;
        const compat = checkSubjectRombelMajorCompatibility(
          aa.subjectId,
          aa.classId
        );
        if (
          compat.eligible &&
          !entry.rombels.some((r) => r._id === String(aa.classId._id))
        ) {
          entry.rombels.push({
            _id: String(aa.classId._id),
            name: aa.classId.name,
            grade: aa.classId.grade,
            departmentId: aa.classId.departmentId || null,
          });
        }
      }

      const subjectAssignments = Array.from(subjectMap.values());
      const mergedSubjects = subjectAssignments.map((sa) => sa.subject);

      return {
        ...t,
        subjects: mergedSubjects,
        subjectAssignments,
        isHomeroomTeacher: Boolean(assignedClass),
        homeroomClassId: assignedClass || null,
      };
    });

    if (isHomeroom === "true") {
      formattedTeachers = formattedTeachers.filter((t) => t.isHomeroomTeacher);
    }

    return NextResponse.json({ success: true, data: formattedTeachers });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat data guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const body = await req.json();

    const {
      name,
      kodeGuru,
      nip,
      email,
      loginUsername,
      username,
      password,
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
    } = body;

    if (
      (Array.isArray(subjects) && subjects.length > 0) ||
      (Array.isArray(subjectAssignments) && subjectAssignments.length > 0)
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Penugasan mata pelajaran dan rombel guru dikelola melalui menu Penugasan Mapel.",
        },
        { status: 403 }
      );
    }

    if (!name || !email) {
      return NextResponse.json(
        { success: false, message: "Nama lengkap dan email wajib diisi" },
        { status: 400 }
      );
    }

    const kodeValidation = validateKodeGuru(kodeGuru);
    if (!kodeValidation.valid) {
      return NextResponse.json(
        { success: false, message: kodeValidation.error },
        { status: 400 }
      );
    }

    await ensureUserKodeGuruIndex();

    const existingKodeGuru = await User.findOne({
      kodeGuru: kodeValidation.value,
    })
      .select("_id name role")
      .lean();
    if (existingKodeGuru) {
      return NextResponse.json(
        {
          success: false,
          message: `Kode Guru ${kodeValidation.value} sudah digunakan oleh ${(existingKodeGuru as { name?: string }).name || "guru lain"}.`,
        },
        { status: 409 }
      );
    }

    const existingEmail = await User.findOne({
      email: email.toLowerCase().trim(),
    });
    if (existingEmail) {
      return NextResponse.json(
        { success: false, message: `Email ${email} sudah digunakan` },
        { status: 400 }
      );
    }

    if (nip) {
      const existingNip = await User.findOne({ nip: nip.trim() });
      if (existingNip) {
        return NextResponse.json(
          { success: false, message: `NIP ${nip} sudah terdaftar` },
          { status: 400 }
        );
      }
    }

    let resolvedUsername: string;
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
        "guru"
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
      resolvedUsername = validation.username;
    } else {
      resolvedUsername = await generateInitialUsername({
        email: email.toLowerCase().trim(),
        name: name.trim(),
        nip: nip ? nip.trim() : undefined,
        role: "guru",
      });
    }

    const hashedPassword = await bcrypt.hash(password || "password123", 10);
    const parsedJoinDate = joinDate ? new Date(joinDate) : new Date();
    const parsedTahunBergabung = tahunBergabung
      ? String(tahunBergabung).trim()
      : parsedJoinDate.getFullYear().toString();
    const parsedJoinYear =
      parseInt(parsedTahunBergabung, 10) || parsedJoinDate.getFullYear();

    if (isHomeroomTeacher && homeroomClassId) {
      const targetClass = await ClassModel.findById(homeroomClassId);
      if (targetClass && targetClass.homeroomTeacherId) {
        return NextResponse.json(
          {
            success: false,
            message: `Kelas ${targetClass.name} sudah memiliki wali kelas`,
          },
          { status: 400 }
        );
      }
    }

    const validLastEducation =
      typeof lastEducation === "string" && lastEducation.trim().length > 0
        ? lastEducation.trim()
        : undefined;

    const teacher = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      role: "guru",
      loginUsername: resolvedUsername,
      isActivated: false,
      mustChangePassword: true,
      activatedAt: null,
      kodeGuru: kodeValidation.value,
      nip: nip ? nip.trim() : undefined,
      degree: degree ? degree.trim() : undefined,
      ...(validLastEducation ? { lastEducation: validLastEducation } : {}),
      photoUrl,
      subjects: [],
      joinDate: parsedJoinDate,
      tahunBergabung: parsedTahunBergabung,
      joinYear: parsedJoinYear,
      isHomeroomTeacher: Boolean(isHomeroomTeacher),
      homeroomClassId:
        isHomeroomTeacher && homeroomClassId ? homeroomClassId : undefined,
      phone,
      isActive: true,
    });

    if (isHomeroomTeacher && homeroomClassId) {
      await ClassModel.findByIdAndUpdate(homeroomClassId, {
        homeroomTeacherId: teacher._id,
      });
    }

    const populated = await User.findById(teacher._id)
      .populate({
        path: "subjects",
        select: "name code category departmentId",
        populate: { path: "departmentId", select: "name code" },
      })
      .populate("homeroomClassId", "name grade")
      .select("-password");

    return NextResponse.json(
      { success: true, data: populated },
      { status: 201 }
    );
  } catch (err: any) {
    if (err && err.code === 11000) {
      return NextResponse.json(
        {
          success: false,
          message: "Email, Kode Guru, NIP, atau username sudah digunakan",
        },
        { status: 409 }
      );
    }
    const message =
      err instanceof Error ? err.message : "Gagal menambahkan data guru";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
