import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireRole } from "@/lib/session";
import {
  buildSubjectApplicabilityMongoFilter,
  formatApplicableGradesLabel,
  getSubjectApplicableGrades,
  isSubjectApplicableTo,
  normalizeSubjectCategory,
  type ApplicableGrade,
} from "@/lib/subject-classification";
import {
  collectDistinctSubjectIdsForTeacher,
  MAX_SUBJECTS_PER_TEACHER_V2,
  resolveRombelAssignments,
  type TeacherRefSummary,
} from "@/lib/penugasan-mapel-2";
import {
  AcademicYear,
  ClassModel,
  Department,
  Subject,
  SubjectGroupAssignment,
  SubjectRombelOverride,
} from "@/models";

export async function GET(req: Request) {
  const { error } = await requireRole("admin");
  if (error) return error;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const requestedYearId = searchParams.get("academicYearId");
    const requestedDeptId = searchParams.get("departmentId");
    const requestedGradeRaw = Number(searchParams.get("grade") || "10");
    const selectedGrade: ApplicableGrade =
      requestedGradeRaw === 11 || requestedGradeRaw === 12
        ? requestedGradeRaw
        : 10;

    const [academicYears, departments] = await Promise.all([
      AcademicYear.find({})
        .sort({ isActive: -1, name: -1, semester: -1 })
        .lean() as unknown as Promise<
        Array<{
          _id: mongoose.Types.ObjectId;
          name: string;
          semester: string;
          isActive: boolean;
        }>
      >,
      Department.find({ isActive: true })
        .sort({ code: 1 })
        .select("_id name code")
        .lean() as unknown as Promise<
        Array<{
          _id: mongoose.Types.ObjectId;
          name: string;
          code: string;
        }>
      >,
    ]);

    const activeYear = academicYears.find((y) => y.isActive) || academicYears[0];
    const selectedYear =
      (requestedYearId &&
        academicYears.find((y) => String(y._id) === requestedYearId)) ||
      activeYear ||
      null;

    const selectedDept =
      (requestedDeptId &&
        departments.find((d) => String(d._id) === requestedDeptId)) ||
      departments[0] ||
      null;

    if (!selectedYear || !selectedDept) {
      return NextResponse.json({
        success: true,
        data: {
          academicYears: academicYears.map((y) => ({
            _id: String(y._id),
            name: y.name,
            semester: y.semester,
            isActive: y.isActive,
          })),
          departments: departments.map((d) => ({
            _id: String(d._id),
            name: d.name,
            code: d.code,
          })),
          selectedAcademicYearId: selectedYear ? String(selectedYear._id) : null,
          selectedDepartmentId: selectedDept ? String(selectedDept._id) : null,
          selectedGrade,
          rombels: [],
          subjects: [],
          summary: {
            applicableSubjects: 0,
            assignedWithDefault: 0,
            unassignedSubjects: 0,
            totalOverrides: 0,
            noEligibleTeachers: 0,
          },
        },
      });
    }

    const selectedAcademicYearId = String(selectedYear._id);
    const selectedDepartmentId = String(selectedDept._id);

    const subjectFilter = buildSubjectApplicabilityMongoFilter({
      departmentId: selectedDepartmentId,
      grade: selectedGrade,
    });

    const [
      applicableSubjects,
      rombels,
      groupAssignments,
      yearGroupDefaults,
      yearRombelOverrides,
    ] = await Promise.all([
      Subject.find(subjectFilter)
        .populate("departmentId", "name code")
        .populate("teacherIds", "name kodeGuru degree role isActive")
        .sort({ category: 1, name: 1 })
        .lean() as unknown as Promise<
        Array<{
          _id: mongoose.Types.ObjectId;
          name: string;
          code: string;
          category: string;
          departmentId?: {
            _id: mongoose.Types.ObjectId;
            name: string;
            code: string;
          } | null;
          applicableGrades?: number[];
          grade?: string;
          teacherIds?: Array<{
            _id: mongoose.Types.ObjectId;
            name: string;
            kodeGuru?: string;
            degree?: string;
            role?: string;
            isActive?: boolean;
          }>;
        }>
      >,
      ClassModel.find({
        isActive: true,
        departmentId: selectedDepartmentId,
        grade: String(selectedGrade),
      })
        .select("_id name grade")
        .sort({ name: 1 })
        .lean() as unknown as Promise<
        Array<{
          _id: mongoose.Types.ObjectId;
          name: string;
          grade: string;
        }>
      >,
      SubjectGroupAssignment.find({
        academicYearId: selectedAcademicYearId,
        departmentId: selectedDepartmentId,
        grade: selectedGrade,
      })
        .populate("defaultTeacherId", "name kodeGuru degree role isActive")
        .lean() as unknown as Promise<
        Array<{
          _id: mongoose.Types.ObjectId;
          subjectId: mongoose.Types.ObjectId;
          defaultTeacherId: {
            _id: mongoose.Types.ObjectId;
            name: string;
            kodeGuru?: string;
            degree?: string;
            role?: string;
            isActive?: boolean;
          } | null;
        }>
      >,
      SubjectGroupAssignment.find({
        academicYearId: selectedAcademicYearId,
      })
        .select("defaultTeacherId subjectId")
        .lean() as unknown as Promise<
        Array<{
          defaultTeacherId: mongoose.Types.ObjectId;
          subjectId: mongoose.Types.ObjectId;
        }>
      >,
      SubjectRombelOverride.find({
        academicYearId: selectedAcademicYearId,
      })
        .select("teacherId subjectId")
        .lean() as unknown as Promise<
        Array<{
          teacherId: mongoose.Types.ObjectId;
          subjectId: mongoose.Types.ObjectId;
        }>
      >,
    ]);

    const groupIds = groupAssignments.map((g) => g._id);
    const groupOverrides =
      groupIds.length > 0
        ? ((await SubjectRombelOverride.find({
            groupAssignmentId: { $in: groupIds },
          })
            .populate("teacherId", "name kodeGuru degree role isActive")
            .lean()) as unknown as Array<{
            _id: mongoose.Types.ObjectId;
            groupAssignmentId: mongoose.Types.ObjectId;
            classId: mongoose.Types.ObjectId;
            teacherId: {
              _id: mongoose.Types.ObjectId;
              name: string;
              kodeGuru?: string;
              degree?: string;
              role?: string;
              isActive?: boolean;
            } | null;
          }>)
        : [];

    // Build distinct subject IDs per teacher in the selected academic year
    const defaultsByTeacher = new Map<string, string[]>();
    for (const gd of yearGroupDefaults) {
      const tid = String(gd.defaultTeacherId);
      const list = defaultsByTeacher.get(tid) || [];
      list.push(String(gd.subjectId));
      defaultsByTeacher.set(tid, list);
    }

    const overridesByTeacher = new Map<string, string[]>();
    for (const ro of yearRombelOverrides) {
      const tid = String(ro.teacherId);
      const list = overridesByTeacher.get(tid) || [];
      list.push(String(ro.subjectId));
      overridesByTeacher.set(tid, list);
    }

    const groupBySubjectId = new Map<
      string,
      (typeof groupAssignments)[number]
    >();
    for (const g of groupAssignments) {
      groupBySubjectId.set(String(g.subjectId), g);
    }

    const overridesByGroupId = new Map<
      string,
      Map<string, TeacherRefSummary>
    >();
    let totalOverrides = 0;
    const rombelIdSet = new Set(rombels.map((r) => String(r._id)));

    for (const ov of groupOverrides) {
      if (!ov.teacherId || ov.teacherId.isActive === false) continue;
      const gid = String(ov.groupAssignmentId);
      const cid = String(ov.classId);
      if (rombelIdSet.has(cid)) {
        totalOverrides++;
      }
      if (!overridesByGroupId.has(gid)) {
        overridesByGroupId.set(gid, new Map());
      }
      overridesByGroupId.get(gid)!.set(cid, {
        _id: String(ov.teacherId._id),
        name: ov.teacherId.name,
        kodeGuru: ov.teacherId.kodeGuru,
        degree: ov.teacherId.degree,
      });
    }

    let assignedWithDefault = 0;
    let unassignedSubjects = 0;
    let noEligibleTeachers = 0;

    const seenSubjectIds = new Set<string>();
    const filteredApplicableSubjects = applicableSubjects.filter((sub) => {
      const subId = String(sub._id);
      if (seenSubjectIds.has(subId)) return false;
      if (
        !isSubjectApplicableTo(sub, {
          departmentId: selectedDepartmentId,
          grade: selectedGrade,
        })
      ) {
        return false;
      }
      seenSubjectIds.add(subId);
      return true;
    });

    const subjectItems = filteredApplicableSubjects.map((sub) => {
      const subId = String(sub._id);
      const eligibleTeachers = (sub.teacherIds || [])
        .filter((t) => t && t.role === "guru" && t.isActive !== false)
        .map((t) => {
          const tid = String(t._id);
          const distinctSubjectIds = collectDistinctSubjectIdsForTeacher({
            defaultSubjectIds: defaultsByTeacher.get(tid) || [],
            overrideSubjectIds: overridesByTeacher.get(tid) || [],
          });
          return {
            _id: tid,
            name: t.name,
            kodeGuru: t.kodeGuru,
            degree: t.degree,
            assignedSubjectIdsInYear: distinctSubjectIds,
            assignedSubjectCountInYear: distinctSubjectIds.length,
            canTakeThisSubject:
              distinctSubjectIds.includes(subId) ||
              distinctSubjectIds.length < MAX_SUBJECTS_PER_TEACHER_V2,
          };
        });

      const eligibleIdSet = new Set(eligibleTeachers.map((t) => t._id));
      const group = groupBySubjectId.get(subId) || null;

      const defaultTeacher: TeacherRefSummary | null =
        group &&
        group.defaultTeacherId &&
        group.defaultTeacherId.isActive !== false
          ? {
              _id: String(group.defaultTeacherId._id),
              name: group.defaultTeacherId.name,
              kodeGuru: group.defaultTeacherId.kodeGuru,
              degree: group.defaultTeacherId.degree,
            }
          : null;

      const overrideMap = group
        ? overridesByGroupId.get(String(group._id)) || new Map()
        : new Map<string, TeacherRefSummary>();

      const resolvedRombels = resolveRombelAssignments({
        rombels: rombels.map((r) => ({
          _id: String(r._id),
          name: r.name,
          grade: r.grade,
        })),
        defaultTeacher,
        overridesByClassId: overrideMap,
      });

      const grades = getSubjectApplicableGrades(sub);

      let status:
        | "Belum Ditugaskan"
        | "Sudah Ditugaskan"
        | "Belum Ada Guru Pengampu"
        | "Perlu Perhatian" = "Belum Ditugaskan";
      let statusNote: string | null = null;

      if (eligibleTeachers.length === 0) {
        status = "Belum Ada Guru Pengampu";
        statusNote =
          "Belum ada Guru Pengampu yang ditautkan pada mata pelajaran ini.";
        noEligibleTeachers++;
      } else if (!group || !defaultTeacher) {
        status = "Belum Ditugaskan";
        unassignedSubjects++;
      } else if (!eligibleIdSet.has(defaultTeacher._id)) {
        status = "Perlu Perhatian";
        statusNote =
          "Guru default saat ini tidak lagi terdaftar sebagai Guru Pengampu mapel ini.";
      } else {
        status = "Sudah Ditugaskan";
        assignedWithDefault++;
      }

      const normalizedCategory = normalizeSubjectCategory(sub.category);

      return {
        _id: subId,
        name: sub.name,
        code: sub.code,
        category: normalizedCategory,
        department:
          normalizedCategory === "Khusus Jurusan" && sub.departmentId
            ? {
                _id: String(sub.departmentId._id),
                name: sub.departmentId.name,
                code: sub.departmentId.code,
              }
            : null,
        applicableGrades: grades,
        applicableGradesLabel: formatApplicableGradesLabel(grades),
        eligibleTeachers,
        groupAssignmentId: group ? String(group._id) : null,
        defaultTeacher,
        rombels: resolvedRombels,
        overrideCount: resolvedRombels.filter((r) => r.isOverridden).length,
        status,
        statusNote,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        academicYears: academicYears.map((y) => ({
          _id: String(y._id),
          name: y.name,
          semester: y.semester,
          isActive: y.isActive,
        })),
        departments: departments.map((d) => ({
          _id: String(d._id),
          name: d.name,
          code: d.code,
        })),
        selectedAcademicYearId,
        selectedDepartmentId,
        selectedGrade,
        rombels: rombels.map((r) => ({
          _id: String(r._id),
          name: r.name,
          grade: r.grade,
        })),
        subjects: subjectItems,
        summary: {
          applicableSubjects: subjectItems.length,
          assignedWithDefault,
          unassignedSubjects,
          totalOverrides,
          noEligibleTeachers,
        },
      },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat Penugasan Mapel 2";
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
