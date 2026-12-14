export type AssignmentResolutionType = "DEFAULT" | "OVERRIDE" | "UNASSIGNED";

export interface TeacherRefSummary {
  _id: string;
  name: string;
  kodeGuru?: string;
  degree?: string;
}

export interface RombelResolutionItem {
  classId: string;
  className: string;
  grade: string;
  assignmentType: AssignmentResolutionType;
  assignedTeacher: TeacherRefSummary | null;
  isOverridden: boolean;
}

/**
 * Pure assignment resolution for a group (AcademicYear + Jurusan + Grade + Subject).
 * Any rombel in the group—including newly created rombels—inherits `defaultTeacher`
 * unless an explicit override exists in `overridesByClassId`.
 */
export function resolveRombelAssignments(params: {
  rombels: Array<{ _id: string; name: string; grade: string }>;
  defaultTeacher: TeacherRefSummary | null;
  overridesByClassId: Map<string, TeacherRefSummary>;
}): RombelResolutionItem[] {
  const { rombels, defaultTeacher, overridesByClassId } = params;

  return rombels.map((rombel) => {
    const classId = String(rombel._id);
    const overrideTeacher = overridesByClassId.get(classId) || null;

    if (overrideTeacher) {
      return {
        classId,
        className: rombel.name,
        grade: rombel.grade,
        assignmentType: "OVERRIDE",
        assignedTeacher: overrideTeacher,
        isOverridden: true,
      };
    }

    if (defaultTeacher) {
      return {
        classId,
        className: rombel.name,
        grade: rombel.grade,
        assignmentType: "DEFAULT",
        assignedTeacher: defaultTeacher,
        isOverridden: false,
      };
    }

    return {
      classId,
      className: rombel.name,
      grade: rombel.grade,
      assignmentType: "UNASSIGNED",
      assignedTeacher: null,
      isOverridden: false,
    };
  });
}

/**
 * Pure helper to compute distinct subject IDs assigned to a teacher in a single
 * academic year across both group defaults and individual rombel overrides.
 */
export function collectDistinctSubjectIdsForTeacher(params: {
  defaultSubjectIds: string[];
  overrideSubjectIds: string[];
}): string[] {
  const distinct = new Set<string>();
  for (const sid of params.defaultSubjectIds) {
    if (sid) distinct.add(String(sid));
  }
  for (const sid of params.overrideSubjectIds) {
    if (sid) distinct.add(String(sid));
  }
  return Array.from(distinct);
}
