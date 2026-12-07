import mongoose, { Schema, Document, Model } from "mongoose";

export const TEACHER_ACTIVITY_TYPES = [
  "create_assignment",
  "update_assignment",
  "create_quiz",
  "update_quiz",
  "upload_material",
  "create_post",
  "grade_submission",
  "update_grade",
  "create_class",
  "archive_class",
] as const;

export type TeacherActivityType = (typeof TEACHER_ACTIVITY_TYPES)[number];

export interface ITeacherActivityLog extends Document {
  teacherId: mongoose.Types.ObjectId;
  teacherName: string;
  activityType: TeacherActivityType;
  subjectId?: mongoose.Types.ObjectId | null;
  subjectName?: string;
  courseClassId?: mongoose.Types.ObjectId | null;
  courseClassName?: string;
  rombelId?: mongoose.Types.ObjectId | null;
  rombelName?: string;
  academicYear?: string;
  recordType: "assignment" | "quiz" | "material" | "post" | "submission" | "course_class";
  recordId: mongoose.Types.ObjectId;
  recordTitle: string;
  description: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const TeacherActivityLogSchema = new Schema<ITeacherActivityLog>(
  {
    teacherId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    teacherName: { type: String, required: true, trim: true },
    activityType: {
      type: String,
      enum: TEACHER_ACTIVITY_TYPES,
      required: true,
      index: true,
    },
    subjectId: { type: Schema.Types.ObjectId, ref: "Subject", default: null },
    subjectName: { type: String, default: "" },
    courseClassId: { type: Schema.Types.ObjectId, ref: "CourseClass", default: null },
    courseClassName: { type: String, default: "" },
    rombelId: { type: Schema.Types.ObjectId, ref: "ClassModel", default: null },
    rombelName: { type: String, default: "" },
    academicYear: { type: String, default: "", index: true },
    recordType: {
      type: String,
      enum: ["assignment", "quiz", "material", "post", "submission", "course_class"],
      required: true,
    },
    recordId: { type: Schema.Types.ObjectId, required: true },
    recordTitle: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

TeacherActivityLogSchema.index({ createdAt: -1 });
TeacherActivityLogSchema.index({ teacherId: 1, createdAt: -1 });
TeacherActivityLogSchema.index({ academicYear: 1, activityType: 1, createdAt: -1 });

export const TeacherActivityLog: Model<ITeacherActivityLog> =
  mongoose.models.TeacherActivityLog ||
  mongoose.model<ITeacherActivityLog>("TeacherActivityLog", TeacherActivityLogSchema);
