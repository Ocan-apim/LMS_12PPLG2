import mongoose, { Schema, models, model } from "mongoose";
import type {
  ApplicableGrade,
  LegacySubjectCategory,
} from "@/lib/subject-classification";

export interface ISubject {
  name: string;
  code: string;
  category: LegacySubjectCategory;
  departmentId?: mongoose.Types.ObjectId;
  applicableGrades?: ApplicableGrade[];
  grade?: string;
  description?: string;
  teacherIds: mongoose.Types.ObjectId[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const SubjectSchema = new Schema<ISubject>(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    category: {
      type: String,
      enum: ["Umum", "Khusus Jurusan", "Kejuruan"],
      default: "Umum",
    },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department" },
    applicableGrades: {
      type: [Number],
      enum: [10, 11, 12],
      default: undefined,
    },
    grade: { type: String, default: "Semua" },
    description: { type: String, trim: true },
    teacherIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

SubjectSchema.index({ isActive: 1, category: 1, applicableGrades: 1 });
SubjectSchema.index({ isActive: 1, departmentId: 1, applicableGrades: 1 });

const existingSubjectModel = models.Subject as
  | mongoose.Model<ISubject>
  | undefined;
if (existingSubjectModel) {
  const categoryPath = existingSubjectModel.schema.path("category") as
    | { enumValues?: string[] }
    | undefined;
  const hasKhususJurusan =
    Array.isArray(categoryPath?.enumValues) &&
    categoryPath.enumValues.includes("Khusus Jurusan");
  const hasApplicableGrades = Boolean(
    existingSubjectModel.schema.path("applicableGrades")
  );
  if (!hasKhususJurusan || !hasApplicableGrades) {
    delete models.Subject;
  }
}

export const Subject =
  models.Subject || model<ISubject>("Subject", SubjectSchema);
