import mongoose from "mongoose";
import {
  Subject,
  SubjectGroupAssignment,
  SubjectRombelOverride,
  User,
} from "@/models";

import {
  collectDistinctSubjectIdsForTeacher,
  resolveRombelAssignments,
  type AssignmentResolutionType,
  type RombelResolutionItem,
  type TeacherRefSummary,
} from "./penugasan-mapel-2-pure";

export {
  collectDistinctSubjectIdsForTeacher,
  resolveRombelAssignments,
  type AssignmentResolutionType,
  type RombelResolutionItem,
  type TeacherRefSummary,
};

export const MAX_SUBJECTS_PER_TEACHER_V2 = 2;

/**
 * Returns the distinct active Subject IDs assigned to a teacher in the selected
 * academic year across SubjectGroupAssignment (default) and SubjectRombelOverride.
 * Never reads or writes legacy AcademicAssignment records.
 */
export async function getTeacherDistinctSubjectIdsV2(
  teacherId: string,
  academicYearId: string
): Promise<string[]> {
  if (
    !mongoose.Types.ObjectId.isValid(teacherId) ||
    !mongoose.Types.ObjectId.isValid(academicYearId)
  ) {
    return [];
  }

  const teacherObjId = new mongoose.Types.ObjectId(teacherId);
  const yearObjId = new mongoose.Types.ObjectId(academicYearId);

  const [groupDefaults, rombelOverrides] = await Promise.all([
    SubjectGroupAssignment.find({
      academicYearId: yearObjId,
      defaultTeacherId: teacherObjId,
    })
      .select("subjectId")
      .lean() as unknown as Promise<Array<{ subjectId: mongoose.Types.ObjectId }>>,
    SubjectRombelOverride.find({
      academicYearId: yearObjId,
      teacherId: teacherObjId,
    })
      .select("subjectId")
      .lean() as unknown as Promise<Array<{ subjectId: mongoose.Types.ObjectId }>>,
  ]);

  const rawIds = collectDistinctSubjectIdsForTeacher({
    defaultSubjectIds: groupDefaults.map((g) => String(g.subjectId)),
    overrideSubjectIds: rombelOverrides.map((o) => String(o.subjectId)),
  });

  if (rawIds.length === 0) return [];

  const activeSubjects = (await Subject.find({
    _id: { $in: rawIds.map((id) => new mongoose.Types.ObjectId(id)) },
    isActive: true,
  })
    .select("_id")
    .lean()) as unknown as Array<{ _id: mongoose.Types.ObjectId }>;

  return activeSubjects.map((s) => String(s._id));
}

/**
 * Validates whether a teacher can be assigned (as default or override) to a subject
 * in the selected academic year.
 */
export async function validateTeacherAssignmentForSubjectV2(params: {
  teacherId: string;
  subjectId: string;
  academicYearId: string;
}): Promise<{
  valid: boolean;
  status?: number;
  message?: string;
  teacher?: TeacherRefSummary;
}> {
  const { teacherId, subjectId, academicYearId } = params;

  if (
    !mongoose.Types.ObjectId.isValid(teacherId) ||
    !mongoose.Types.ObjectId.isValid(subjectId) ||
    !mongoose.Types.ObjectId.isValid(academicYearId)
  ) {
    return {
      valid: false,
      status: 400,
      message: "Parameter ID guru, mata pelajaran, atau tahun ajaran tidak valid.",
    };
  }

  const [teacher, subject, distinctSubjectIds] = await Promise.all([
    User.findOne({
      _id: teacherId,
      role: "guru",
      isActive: true,
    })
      .select("_id name kodeGuru degree")
      .lean() as unknown as Promise<{
      _id: mongoose.Types.ObjectId;
      name: string;
      kodeGuru?: string;
      degree?: string;
    } | null>,
    Subject.findOne({ _id: subjectId, isActive: true })
      .select("_id name code teacherIds")
      .lean() as unknown as Promise<{
      _id: mongoose.Types.ObjectId;
      name: string;
      code: string;
      teacherIds?: mongoose.Types.ObjectId[];
    } | null>,
    getTeacherDistinctSubjectIdsV2(teacherId, academicYearId),
  ]);

  if (!teacher) {
    return {
      valid: false,
      status: 404,
      message: "Guru tidak ditemukan atau akun guru tidak aktif.",
    };
  }

  if (!subject) {
    return {
      valid: false,
      status: 404,
      message: "Mata pelajaran tidak ditemukan atau tidak aktif.",
    };
  }

  const eligibleTeacherIds = new Set(
    (subject.teacherIds || []).map((id) => String(id))
  );
  if (!eligibleTeacherIds.has(String(teacher._id))) {
    return {
      valid: false,
      status: 403,
      message: `Guru ${teacher.name} tidak terdaftar sebagai Guru Pengampu pada mata pelajaran ${subject.name} (${subject.code}).`,
    };
  }

  const alreadyHasSubject = distinctSubjectIds.includes(String(subject._id));
  if (
    !alreadyHasSubject &&
    distinctSubjectIds.length >= MAX_SUBJECTS_PER_TEACHER_V2
  ) {
    return {
      valid: false,
      status: 400,
      message: `Guru ${teacher.name} sudah mengampu ${distinctSubjectIds.length} mata pelajaran berbeda pada tahun ajaran ini (batas maksimal ${MAX_SUBJECTS_PER_TEACHER_V2} mapel per tahun ajaran).`,
    };
  }

  return {
    valid: true,
    teacher: {
      _id: String(teacher._id),
      name: teacher.name,
      kodeGuru: teacher.kodeGuru,
      degree: teacher.degree,
    },
  };
}
