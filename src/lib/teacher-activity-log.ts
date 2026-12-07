import mongoose from "mongoose";
import {
  TeacherActivityLog,
  type TeacherActivityType,
} from "@/models/TeacherActivityLog";
import { CourseClass } from "@/models/CourseClass";
import { Subject } from "@/models/Subject";
import { ClassModel } from "@/models/Class";
import { User } from "@/models/User";

export interface RecordTeacherActivityInput {
  teacherId: string | mongoose.Types.ObjectId;
  teacherName?: string;
  activityType: TeacherActivityType;
  recordType: "assignment" | "quiz" | "material" | "post" | "submission" | "course_class";
  recordId: string | mongoose.Types.ObjectId;
  recordTitle: string;
  description: string;
  courseClassId?: string | mongoose.Types.ObjectId | null;
  courseClassName?: string;
  subjectId?: string | mongoose.Types.ObjectId | null;
  subjectName?: string;
  rombelId?: string | mongoose.Types.ObjectId | null;
  rombelName?: string;
  academicYear?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Best-effort non-blocking teacher audit logger.
 * Never throws so primary Guru workflows are never interrupted by logging failures.
 */
export async function recordTeacherActivity(
  input: RecordTeacherActivityInput
): Promise<void> {
  try {
    let teacherName = (input.teacherName || "").trim();
    if (!teacherName) {
      const teacher = await User.findById(input.teacherId)
        .select("name")
        .lean<{ name?: string } | null>();
      teacherName = teacher?.name || "Guru";
    }

    let courseClassName = (input.courseClassName || "").trim();
    let subjectId = input.subjectId || null;
    let subjectName = (input.subjectName || "").trim();
    let rombelId = input.rombelId || null;
    let rombelName = (input.rombelName || "").trim();
    let academicYear = (input.academicYear || "").trim();

    if (input.courseClassId) {
      const cc = await CourseClass.findById(input.courseClassId)
        .select("name subjectId classRombelId academicYear")
        .lean<{
          name?: string;
          subjectId?: mongoose.Types.ObjectId;
          classRombelId?: mongoose.Types.ObjectId;
          academicYear?: string;
        } | null>();
      if (cc) {
        if (!courseClassName) courseClassName = cc.name || "";
        if (!subjectId && cc.subjectId) subjectId = cc.subjectId;
        if (!rombelId && cc.classRombelId) rombelId = cc.classRombelId;
        if (!academicYear && cc.academicYear) academicYear = cc.academicYear;
      }
    }

    if (subjectId && !subjectName) {
      const subj = await Subject.findById(subjectId)
        .select("name")
        .lean<{ name?: string } | null>();
      if (subj?.name) subjectName = subj.name;
    }

    if (rombelId && !rombelName) {
      const cls = await ClassModel.findById(rombelId)
        .select("name")
        .lean<{ name?: string } | null>();
      if (cls?.name) rombelName = cls.name;
    }

    await TeacherActivityLog.create({
      teacherId: input.teacherId,
      teacherName,
      activityType: input.activityType,
      subjectId: subjectId || null,
      subjectName,
      courseClassId: input.courseClassId || null,
      courseClassName,
      rombelId: rombelId || null,
      rombelName,
      academicYear,
      recordType: input.recordType,
      recordId: input.recordId,
      recordTitle: input.recordTitle || "Aktivitas Guru",
      description: input.description,
      metadata: input.metadata || {},
    });
  } catch (err) {
    console.error("[TeacherActivityLog] Failed to record activity:", err);
  }
}
