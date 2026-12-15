/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import { isSpecialSubjectCategory } from "@/lib/subject-classification";
import {
  User,
  Subject,
  ClassModel,
  AcademicAssignment,
  AcademicYear,
  CourseClass,
} from "@/models";

export const MAX_SUBJECTS_PER_TEACHER = 2;

export function isCourseClassArchived(courseClass: any): boolean {
  if (!courseClass) return false;
  return courseClass.isActive === false || courseClass.isArchived === true;
}

/**
 * Returns the distinct active Subject IDs currently assigned to a teacher
 * across active AcademicAssignments and User.subjects.
 */
export async function getTeacherActiveDistinctSubjectIds(
  teacherId: string,
  options?: { excludeAssignmentId?: string }
): Promise<string[]> {
  if (!teacherId || !mongoose.Types.ObjectId.isValid(teacherId)) {
    return [];
  }

  const teacherObjId = new mongoose.Types.ObjectId(teacherId);
  const aaQuery: Record<string, unknown> = {
    teacherId: teacherObjId,
    isActive: true,
  };
  if (
    options?.excludeAssignmentId &&
    mongoose.Types.ObjectId.isValid(options.excludeAssignmentId)
  ) {
    aaQuery._id = {
      $ne: new mongoose.Types.ObjectId(options.excludeAssignmentId),
    };
  }

  const [teacherDoc, activeAAs, excludedDoc] = await Promise.all([
    User.findOne({ _id: teacherObjId, role: "guru" }).select("subjects").lean(),
    AcademicAssignment.find(aaQuery).select("subjectId").lean(),
    options?.excludeAssignmentId &&
    mongoose.Types.ObjectId.isValid(options.excludeAssignmentId)
      ? AcademicAssignment.findById(options.excludeAssignmentId)
          .select("teacherId subjectId")
          .lean()
      : Promise.resolve(null),
  ]);

  const rawSubjectIds = new Set<string>();
  for (const aa of activeAAs as any[]) {
    if (aa.subjectId) rawSubjectIds.add(String(aa.subjectId));
  }

  const excludedSubId =
    excludedDoc &&
    String((excludedDoc as any).teacherId) === String(teacherId) &&
    (excludedDoc as any).subjectId
      ? String((excludedDoc as any).subjectId)
      : null;

  if (Array.isArray((teacherDoc as any)?.subjects)) {
    for (const sid of (teacherDoc as any).subjects) {
      if (!sid) continue;
      const sStr = String(sid);
      if (excludedSubId && sStr === excludedSubId && !rawSubjectIds.has(sStr)) {
        continue;
      }
      rawSubjectIds.add(sStr);
    }
  }

  if (rawSubjectIds.size === 0) return [];

  const validSubjects = await Subject.find({
    _id: {
      $in: Array.from(rawSubjectIds).map(
        (id) => new mongoose.Types.ObjectId(id)
      ),
    },
    isActive: true,
  })
    .select("_id")
    .lean();

  return validSubjects.map((s: any) => String(s._id));
}

/**
 * Checks whether a (subjectId, classId) pair is already actively assigned to another
 * active teacher. Enforces the rule that a subject + rombel combination can only
 * have one assigned teacher, while the same rombel can be assigned to different
 * teachers for different subjects.
 */
export async function findConflictingSubjectRombelTeacher(params: {
  subjectId: string | mongoose.Types.ObjectId;
  classId: string | mongoose.Types.ObjectId;
  teacherId: string | mongoose.Types.ObjectId;
  academicYear?: string;
  excludeAssignmentId?: string;
}): Promise<{
  conflict: boolean;
  assignedTeacherId?: string;
  assignedTeacherName?: string;
}> {
  const query: Record<string, unknown> = {
    subjectId: params.subjectId,
    classId: params.classId,
    isActive: true,
    teacherId: { $ne: params.teacherId },
  };
  if (params.academicYear) {
    query.academicYear = params.academicYear;
  }
  if (
    params.excludeAssignmentId &&
    mongoose.Types.ObjectId.isValid(params.excludeAssignmentId)
  ) {
    query._id = {
      $ne: new mongoose.Types.ObjectId(params.excludeAssignmentId),
    };
  }

  const conflicts: any[] = await AcademicAssignment.find(query)
    .populate("teacherId", "name role isActive")
    .lean();

  for (const c of conflicts) {
    if (
      c.teacherId &&
      c.teacherId.role === "guru" &&
      c.teacherId.isActive !== false
    ) {
      return {
        conflict: true,
        assignedTeacherId: String(c.teacherId._id),
        assignedTeacherName: c.teacherId.name || "Guru lain",
      };
    }
  }

  return { conflict: false };
}

/**
 * If a teacher no longer has any active AcademicAssignment for a subject,
 * synchronizes User.subjects and Subject.teacherIds without touching any
 * CourseClass or historical classroom records.
 */
export async function cleanupUnusedTeacherSubjectLink(
  teacherId: string | mongoose.Types.ObjectId,
  subjectId: string | mongoose.Types.ObjectId
): Promise<void> {
  const stillAssigned = await AcademicAssignment.exists({
    teacherId,
    subjectId,
    isActive: true,
  });

  if (!stillAssigned) {
    await Promise.all([
      User.findByIdAndUpdate(teacherId, { $pull: { subjects: subjectId } }),
      Subject.findByIdAndUpdate(subjectId, { $pull: { teacherIds: teacherId } }),
    ]);
  }
}

export async function getActiveAcademicYearString(): Promise<string> {
  const activeYear: any = await AcademicYear.findOne({ isActive: true }).lean();
  if (activeYear && activeYear.name) {
    return `${activeYear.name} - ${activeYear.semester || "Genap"}`;
  }
  return "2024/2025 - Genap";
}

/**
 * Checks whether a subject is eligible for a given rombel's major (department).
 * - General subjects (category === "Umum") can be assigned across all majors.
 * - Specialization subjects (category === "Kejuruan") can ONLY be assigned to rombels
 *   whose major matches the subject's departmentId.
 */
export function checkSubjectRombelMajorCompatibility(
  subject: any,
  rombel: any
): { eligible: boolean; message?: string } {
  if (!subject || !rombel) {
    return {
      eligible: false,
      message: "Data mata pelajaran atau rombel tidak valid.",
    };
  }

  if (!isSpecialSubjectCategory(subject.category)) {
    return { eligible: true };
  }

  const subjectDeptId = subject.departmentId
    ? String(subject.departmentId._id || subject.departmentId)
    : "";
  const subjectDeptCode =
    subject.departmentId && typeof subject.departmentId === "object"
      ? String(subject.departmentId.code || "").toUpperCase()
      : "";

  const rombelDeptId = rombel.departmentId
    ? String(rombel.departmentId._id || rombel.departmentId)
    : "";
  const rombelDeptCode =
    rombel.departmentId && typeof rombel.departmentId === "object"
      ? String(rombel.departmentId.code || "").toUpperCase()
      : "";

  if (subjectDeptId) {
    if (!rombelDeptId || subjectDeptId !== rombelDeptId) {
      const subMajorLabel = subjectDeptCode || "Kejuruan terkait";
      const rombelMajorLabel = rombelDeptCode || rombel.name || "Jurusan lain";
      return {
        eligible: false,
        message: `Mata pelajaran kejuruan "${subject.name}" (${subMajorLabel}) tidak dapat ditugaskan ke Rombel "${rombel.name}" (${rombelMajorLabel}) karena berbeda jurusan.`,
      };
    }
    return { eligible: true };
  }

  // Fallback if a Kejuruan subject has no departmentId reference but its code/name identifies a major code
  if (rombelDeptCode) {
    const subCode = String(subject.code || "").toUpperCase();
    const subName = String(subject.name || "").toUpperCase();
    if (subCode === rombelDeptCode || subName.includes(rombelDeptCode)) {
      return { eligible: true };
    }
  }

  return {
    eligible: false,
    message: `Mata pelajaran kejuruan "${subject.name}" belum memiliki jurusan yang cocok dengan Rombel "${rombel.name}".`,
  };
}

export interface EligibleRombelItem {
  _id: string;
  name: string;
  grade: string;
  academicYear: string;
  studentCount: number;
  departmentId: {
    _id: string;
    name: string;
    code: string;
  } | null;
  generatedClassroomName: string;
  alreadyCreated: boolean;
  existingCourseClassId: string | null;
}

export interface AssignedSubjectWithRombels {
  _id: string;
  name: string;
  code: string;
  category: "Umum" | "Khusus Jurusan" | "Kejuruan";
  departmentId: {
    _id: string;
    name: string;
    code: string;
  } | null;
  eligibleRombels: EligibleRombelItem[];
}

/**
 * Returns all subjects assigned to a teacher along with the active, major-compatible
 * rombels explicitly assigned by Admin to each (teacher, subject) combination.
 */
export async function getTeacherAssignedSubjectsAndRombels(
  teacherId: string,
  academicYear?: string
): Promise<AssignedSubjectWithRombels[]> {
  if (!teacherId || !mongoose.Types.ObjectId.isValid(teacherId)) {
    return [];
  }

  const teacherObjId = new mongoose.Types.ObjectId(teacherId);
  const resolvedYear = academicYear || (await getActiveAcademicYearString());
  const aaFilter: Record<string, unknown> = {
    teacherId: teacherObjId,
    isActive: true,
  };
  if (resolvedYear) {
    aaFilter.academicYear = resolvedYear;
  }

  const ccFilter: Record<string, unknown> = {
    teacherId: teacherObjId,
    isActive: true,
    isArchived: { $ne: true },
  };
  if (resolvedYear) {
    ccFilter.academicYear = resolvedYear;
  }

  const [teacherDoc, directSubjects, academicAssignments, activeCourseClasses] =
    await Promise.all([
      User.findOne({ _id: teacherObjId, role: "guru" })
        .select("_id subjects")
        .lean(),
      Subject.find({ teacherIds: teacherObjId, isActive: true })
        .populate("departmentId", "name code")
        .lean(),
      AcademicAssignment.find(aaFilter)
        .populate({
          path: "subjectId",
          select: "name code category departmentId isActive",
          populate: { path: "departmentId", select: "name code" },
        })
        .populate({
          path: "classId",
          select: "name grade academicYear studentIds departmentId isActive",
          populate: { path: "departmentId", select: "name code" },
        })
        .lean(),
      CourseClass.find(ccFilter)
        .select("_id subjectId classRombelId name")
        .lean(),
    ]);

  if (!teacherDoc) {
    return [];
  }

  const subjectIdSet = new Set<string>();
  if (Array.isArray((teacherDoc as any).subjects)) {
    for (const sid of (teacherDoc as any).subjects) {
      if (sid) subjectIdSet.add(String(sid._id || sid));
    }
  }
  for (const ds of directSubjects as any[]) {
    if (ds?._id) subjectIdSet.add(String(ds._id));
  }
  for (const aa of academicAssignments as any[]) {
    if (aa?.subjectId?._id && aa.subjectId.isActive !== false) {
      subjectIdSet.add(String(aa.subjectId._id));
    }
  }

  if (subjectIdSet.size === 0) {
    return [];
  }

  const allAssignedSubjects = await Subject.find({
    _id: {
      $in: Array.from(subjectIdSet).map(
        (id) => new mongoose.Types.ObjectId(id)
      ),
    },
    isActive: true,
  })
    .populate("departmentId", "name code")
    .sort({ category: 1, name: 1 })
    .lean();

  // Map existing active CourseClass by `${subjectId}__${rombelId}`
  const existingClassBySubAndRombel = new Map<string, string>();
  for (const cc of activeCourseClasses as any[]) {
    if (cc.subjectId && cc.classRombelId) {
      existingClassBySubAndRombel.set(
        `${String(cc.subjectId)}__${String(cc.classRombelId)}`,
        String(cc._id)
      );
    }
  }

  // Group assigned rombels by subjectId from AcademicAssignment
  const rombelsBySubjectId = new Map<string, Map<string, any>>();
  for (const aa of academicAssignments as any[]) {
    const subDoc = aa.subjectId;
    const clsDoc = aa.classId;
    if (!subDoc?._id || !clsDoc?._id) continue;
    if (subDoc.isActive === false || clsDoc.isActive === false) continue;

    // Verify major compatibility
    const compat = checkSubjectRombelMajorCompatibility(subDoc, clsDoc);
    if (!compat.eligible) continue;

    const sid = String(subDoc._id);
    const cid = String(clsDoc._id);
    if (!rombelsBySubjectId.has(sid)) {
      rombelsBySubjectId.set(sid, new Map());
    }
    rombelsBySubjectId.get(sid)!.set(cid, clsDoc);
  }

  return (allAssignedSubjects as any[]).map((sub) => {
    const sid = String(sub._id);
    const rombelMap = rombelsBySubjectId.get(sid) || new Map<string, any>();
    const eligibleRombels: EligibleRombelItem[] = Array.from(
      rombelMap.values()
    )
      .sort((a, b) => String(a.name).localeCompare(String(b.name)))
      .map((r) => {
        const cid = String(r._id);
        const existingId =
          existingClassBySubAndRombel.get(`${sid}__${cid}`) || null;
        return {
          _id: cid,
          name: r.name,
          grade: r.grade,
          academicYear: r.academicYear || "2024/2025 - Genap",
          studentCount: Array.isArray(r.studentIds) ? r.studentIds.length : 0,
          departmentId: r.departmentId
            ? {
                _id: String(r.departmentId._id || r.departmentId),
                name: r.departmentId.name || "",
                code: r.departmentId.code || "",
              }
            : null,
          generatedClassroomName: r.name,
          alreadyCreated: Boolean(existingId),
          existingCourseClassId: existingId,
        };
      });

    return {
      _id: sid,
      name: sub.name,
      code: sub.code,
      category: sub.category || "Umum",
      departmentId: sub.departmentId
        ? {
            _id: String(sub.departmentId._id || sub.departmentId),
            name: sub.departmentId.name || "",
            code: sub.departmentId.code || "",
          }
        : null,
      eligibleRombels,
    };
  });
}

/**
 * Syncs a teacher's assigned subjects AND optional per-subject rombel assignments.
 * Enforces major compatibility and prevents duplicate assignments.
 */
export async function syncTeacherSubjectRombelAssignments(params: {
  teacherId: string;
  subjectIds?: string[];
  subjectAssignments?: Array<{
    subjectId: string;
    rombelIds?: string[];
    classIds?: string[];
  }>;
  academicYear?: string;
}): Promise<{
  valid: boolean;
  status?: number;
  message?: string;
  subjectIds: string[];
}> {
  const { teacherId, subjectIds, subjectAssignments, academicYear } = params;
  if (!teacherId || !mongoose.Types.ObjectId.isValid(teacherId)) {
    return {
      valid: false,
      status: 400,
      message: "ID Guru tidak valid.",
      subjectIds: [],
    };
  }

  const teacherObjId = new mongoose.Types.ObjectId(teacherId);
  const activeYearStr = await getActiveAcademicYearString();
  const yearStr = academicYear || activeYearStr;
  const isEditingActiveYear = !activeYearStr || yearStr === activeYearStr;

  // Collect all unique subjectIds from both subjectIds and subjectAssignments
  const finalSubjectIdSet = new Set<string>();
  if (Array.isArray(subjectIds)) {
    for (const sid of subjectIds) {
      if (sid && mongoose.Types.ObjectId.isValid(String(sid))) {
        finalSubjectIdSet.add(String(sid));
      }
    }
  }
  if (Array.isArray(subjectAssignments)) {
    for (const item of subjectAssignments) {
      if (
        item?.subjectId &&
        mongoose.Types.ObjectId.isValid(String(item.subjectId))
      ) {
        finalSubjectIdSet.add(String(item.subjectId));
      }
    }
  }

  const resolvedSubjectIds = Array.from(finalSubjectIdSet);

  // Enforce maximum 2 distinct subjects per teacher
  if (resolvedSubjectIds.length > MAX_SUBJECTS_PER_TEACHER) {
    return {
      valid: false,
      status: 400,
      message: `Guru hanya dapat ditugaskan maksimal ${MAX_SUBJECTS_PER_TEACHER} mata pelajaran berbeda.`,
      subjectIds: [],
    };
  }

  // Verify all subjects exist
  const subjectDocs =
    resolvedSubjectIds.length > 0
      ? await Subject.find({
          _id: {
            $in: resolvedSubjectIds.map(
              (id) => new mongoose.Types.ObjectId(id)
            ),
          },
          isActive: true,
        })
          .populate("departmentId", "name code")
          .lean()
      : [];

  if (subjectDocs.length !== resolvedSubjectIds.length) {
    return {
      valid: false,
      status: 400,
      message: "Salah satu mata pelajaran yang dipilih tidak ditemukan atau tidak aktif.",
      subjectIds: [],
    };
  }

  const subjectById = new Map<string, any>();
  for (const s of subjectDocs as any[]) {
    subjectById.set(String(s._id), s);
  }

  // If subjectAssignments is provided, validate all rombels and their major eligibility first
  const validatedPairs: Array<{
    subjectId: mongoose.Types.ObjectId;
    rombelIds: mongoose.Types.ObjectId[];
  }> = [];

  if (Array.isArray(subjectAssignments)) {
    for (const item of subjectAssignments) {
      if (!item?.subjectId) continue;
      const subDoc = subjectById.get(String(item.subjectId));
      if (!subDoc) continue;

      const rawRombels = Array.isArray(item.rombelIds)
        ? item.rombelIds
        : Array.isArray(item.classIds)
        ? item.classIds
        : [];

      const uniqueRombelIdStrs = Array.from(
        new Set(rawRombels.map((r) => String(r || "").trim()).filter(Boolean))
      );

      for (const rid of uniqueRombelIdStrs) {
        if (!mongoose.Types.ObjectId.isValid(rid)) {
          return {
            valid: false,
            status: 400,
            message: `ID Rombel tidak valid: ${rid}`,
            subjectIds: [],
          };
        }
      }

      const rombelDocs =
        uniqueRombelIdStrs.length > 0
          ? await ClassModel.find({
              _id: {
                $in: uniqueRombelIdStrs.map(
                  (id) => new mongoose.Types.ObjectId(id)
                ),
              },
              isActive: true,
            })
              .populate("departmentId", "name code")
              .lean()
          : [];

      if (rombelDocs.length !== uniqueRombelIdStrs.length) {
        return {
          valid: false,
          status: 404,
          message:
            "Salah satu Rombel yang dipilih tidak ditemukan atau tidak aktif.",
          subjectIds: [],
        };
      }

      for (const rDoc of rombelDocs as any[]) {
        const compat = checkSubjectRombelMajorCompatibility(subDoc, rDoc);
        if (!compat.eligible) {
          return {
            valid: false,
            status: 400,
            message: compat.message,
            subjectIds: [],
          };
        }

        // Enforce single teacher per (subjectId, rombelId) combination within this academic year
        const conflictCheck = await findConflictingSubjectRombelTeacher({
          subjectId: subDoc._id,
          classId: rDoc._id,
          teacherId: teacherObjId,
          academicYear: yearStr,
        });
        if (conflictCheck.conflict) {
          return {
            valid: false,
            status: 409,
            message: `Mata pelajaran "${subDoc.name}" pada Rombel "${rDoc.name}" sudah ditugaskan kepada guru ${conflictCheck.assignedTeacherName}. Satu kombinasi mata pelajaran dan rombel hanya boleh memiliki 1 guru pengampu.`,
            subjectIds: [],
          };
        }
      }

      validatedPairs.push({
        subjectId: new mongoose.Types.ObjectId(String(subDoc._id)),
        rombelIds: uniqueRombelIdStrs.map(
          (id) => new mongoose.Types.ObjectId(id)
        ),
      });
    }
  }

  // Sync User.subjects and Subject.teacherIds ONLY when editing the active academic year
  const subjectObjIds = resolvedSubjectIds.map(
    (id) => new mongoose.Types.ObjectId(id)
  );

  const syncOps: Promise<unknown>[] = [
    // Remove academic assignments for subjects no longer assigned to this teacher in this academic year
    AcademicAssignment.deleteMany({
      teacherId: teacherObjId,
      academicYear: yearStr,
      ...(subjectObjIds.length > 0
        ? { subjectId: { $nin: subjectObjIds } }
        : {}),
    }),
  ];

  if (isEditingActiveYear) {
    syncOps.push(
      User.findByIdAndUpdate(teacherObjId, {
        $set: { subjects: subjectObjIds },
      }),
      Subject.updateMany(
        { teacherIds: teacherObjId, _id: { $nin: subjectObjIds } },
        { $pull: { teacherIds: teacherObjId } }
      )
    );
    if (subjectObjIds.length > 0) {
      syncOps.push(
        Subject.updateMany(
          { _id: { $in: subjectObjIds } },
          { $addToSet: { teacherIds: teacherObjId } }
        )
      );
    }
  }

  await Promise.all(syncOps);

  // Sync per-subject rombel assignments if provided (strictly scoped to academicYear: yearStr)
  for (const pair of validatedPairs) {
    // Remove rombel assignments for this (teacher, subject, yearStr) not in pair.rombelIds
    await AcademicAssignment.deleteMany({
      teacherId: teacherObjId,
      subjectId: pair.subjectId,
      academicYear: yearStr,
      ...(pair.rombelIds.length > 0
        ? { classId: { $nin: pair.rombelIds } }
        : {}),
    });

    for (const rombelObjId of pair.rombelIds) {
      const existing = await AcademicAssignment.findOne({
        teacherId: teacherObjId,
        subjectId: pair.subjectId,
        classId: rombelObjId,
        academicYear: yearStr,
      });
      if (existing) {
        if (!existing.isActive) {
          existing.isActive = true;
          await existing.save();
        }
      } else {
        await AcademicAssignment.create({
          teacherId: teacherObjId,
          subjectId: pair.subjectId,
          classId: rombelObjId,
          academicYear: yearStr,
          isActive: true,
        });
      }
    }
  }

  return {
    valid: true,
    subjectIds: resolvedSubjectIds,
  };
}

/**
 * Authoritative server-side validation for Guru Mapel Class creation (PART 2 Section 5).
 * Verifies:
 * 1. The authenticated user is an active Guru.
 * 2. The selected subject exists and is active.
 * 3. The subject is assigned to that authenticated teacher.
 * 4. The selected rombel exists and is active.
 * 5. The rombel is explicitly assigned to that teacher-subject combination.
 * 6. The subject is eligible for that rombel's major.
 * 7. The classroom name is generated from trusted database data (rombel.name), never user input.
 */
export async function validateGuruMapelClassCreation(params: {
  teacherId: string;
  userRole: string;
  subjectId: unknown;
  classRombelId: unknown;
  assignedRombelIds?: unknown;
  password: unknown;
}): Promise<{
  valid: boolean;
  status: number;
  message?: string;
  teacherDoc?: any;
  subjectDoc?: any;
  rombelDoc?: any;
  generatedClassroomName?: string;
  cleanPassword?: string;
}> {
  const {
    teacherId,
    userRole,
    subjectId,
    classRombelId,
    assignedRombelIds,
    password,
  } = params;

  // 1. Authenticated user must be a Guru
  if (userRole !== "guru") {
    return {
      valid: false,
      status: 403,
      message: "Akses ditolak: Hanya Guru yang dapat membuat Kelas Mapel.",
    };
  }

  if (!teacherId || !mongoose.Types.ObjectId.isValid(teacherId)) {
    return {
      valid: false,
      status: 401,
      message: "Sesi Guru tidak valid.",
    };
  }

  const teacherDoc: any = await User.findOne({
    _id: teacherId,
    role: "guru",
    isActive: true,
  }).lean();

  if (!teacherDoc) {
    return {
      valid: false,
      status: 403,
      message: "Akun Guru tidak ditemukan atau tidak aktif.",
    };
  }

  // 2. Selected subject must be present and exist in DB
  if (
    !subjectId ||
    typeof subjectId !== "string" ||
    !subjectId.trim() ||
    !mongoose.Types.ObjectId.isValid(subjectId.trim())
  ) {
    return {
      valid: false,
      status: 400,
      message: "Mata pelajaran wajib dipilih.",
    };
  }

  const cleanSubjectId = subjectId.trim();
  const subjectDoc: any = await Subject.findOne({
    _id: cleanSubjectId,
    isActive: true,
  })
    .populate("departmentId", "name code")
    .lean();

  if (!subjectDoc) {
    return {
      valid: false,
      status: 404,
      message: "Mata pelajaran yang dipilih tidak ditemukan atau tidak aktif.",
    };
  }

  const activeYearStr = await getActiveAcademicYearString();

  // 3. The subject must be assigned to that authenticated teacher
  const teacherSubjectIds = Array.isArray(teacherDoc.subjects)
    ? teacherDoc.subjects.map((s: any) => String(s._id || s))
    : [];
  const subjectTeacherIds = Array.isArray(subjectDoc.teacherIds)
    ? subjectDoc.teacherIds.map((t: any) => String(t._id || t))
    : [];
  const hasAcademicAssignmentForSubject = await AcademicAssignment.exists({
    teacherId: teacherDoc._id,
    subjectId: subjectDoc._id,
    isActive: true,
    ...(activeYearStr ? { academicYear: activeYearStr } : {}),
  });

  const isSubjectAssignedToTeacher =
    teacherSubjectIds.includes(String(subjectDoc._id)) ||
    subjectTeacherIds.includes(String(teacherDoc._id)) ||
    Boolean(hasAcademicAssignmentForSubject);

  if (!isSubjectAssignedToTeacher) {
    return {
      valid: false,
      status: 403,
      message: `Akses ditolak: Mata pelajaran "${subjectDoc.name}" tidak ditugaskan kepada akun Guru Anda.`,
    };
  }

  // 4. Rombel is mandatory (exactly 1 rombel) and must exist in DB
  if (Array.isArray(classRombelId)) {
    return {
      valid: false,
      status: 400,
      message: "Setiap Kelas Mapel hanya boleh ditetapkan ke tepat 1 Rombel.",
    };
  }

  if (Array.isArray(assignedRombelIds) && assignedRombelIds.length > 1) {
    return {
      valid: false,
      status: 400,
      message: "Setiap Kelas Mapel hanya boleh memiliki 1 Rombel tujuan.",
    };
  }

  const selectedRombelId =
    typeof classRombelId === "string" && classRombelId.trim()
      ? classRombelId.trim()
      : Array.isArray(assignedRombelIds) &&
        assignedRombelIds.length === 1 &&
        typeof assignedRombelIds[0] === "string"
      ? assignedRombelIds[0].trim()
      : "";

  if (!selectedRombelId || !mongoose.Types.ObjectId.isValid(selectedRombelId)) {
    return {
      valid: false,
      status: 400,
      message: "Wajib memilih 1 Rombel tujuan sebelum membuat Kelas Mapel.",
    };
  }

  const rombelDoc: any = await ClassModel.findOne({
    _id: selectedRombelId,
    isActive: true,
  })
    .populate("departmentId", "name code")
    .lean();

  if (!rombelDoc) {
    return {
      valid: false,
      status: 404,
      message: "Rombel yang dipilih tidak ditemukan atau tidak aktif.",
    };
  }

  // 5. The rombel must be explicitly assigned to that teacher-subject combination
  const assignedCombo = await AcademicAssignment.findOne({
    teacherId: teacherDoc._id,
    subjectId: subjectDoc._id,
    classId: rombelDoc._id,
    isActive: true,
    ...(activeYearStr ? { academicYear: activeYearStr } : {}),
  }).lean();

  if (!assignedCombo) {
    return {
      valid: false,
      status: 403,
      message: `Akses ditolak: Rombel "${rombelDoc.name}" tidak ditugaskan kepada Anda untuk mata pelajaran "${subjectDoc.name}".`,
    };
  }

  // 6. The subject must be eligible for that rombel's major
  const majorCheck = checkSubjectRombelMajorCompatibility(subjectDoc, rombelDoc);
  if (!majorCheck.eligible) {
    return {
      valid: false,
      status: 400,
      message: majorCheck.message,
    };
  }

  // 7. Password is required
  if (!password || typeof password !== "string" || !password.trim()) {
    return {
      valid: false,
      status: 400,
      message: "Password undangan kelas wajib diisi.",
    };
  }

  // 8. Prevent duplicate active Mapel Class for the same (teacherId, subjectId, classRombelId, academicYear)
  const duplicateActiveClass = await CourseClass.findOne({
    teacherId: teacherDoc._id,
    subjectId: subjectDoc._id,
    classRombelId: rombelDoc._id,
    ...(activeYearStr ? { academicYear: activeYearStr } : {}),
    isActive: true,
    isArchived: { $ne: true },
  }).lean();

  if (duplicateActiveClass) {
    return {
      valid: false,
      status: 409,
      message: `Kelas Mapel aktif untuk mata pelajaran "${subjectDoc.name}" pada Rombel "${rombelDoc.name}" sudah dibuat sebelumnya.`,
    };
  }

  // 9. Authoritatively generate classroom name from trusted rombel document
  const generatedClassroomName = String(rombelDoc.name).trim();

  return {
    valid: true,
    status: 200,
    teacherDoc,
    subjectDoc,
    rombelDoc,
    generatedClassroomName,
    cleanPassword: password.trim(),
  };
}
