import mongoose, { Schema, models, model } from "mongoose";

export interface ISubjectGroupAssignment {
  academicYearId: mongoose.Types.ObjectId;
  departmentId: mongoose.Types.ObjectId;
  grade: 10 | 11 | 12;
  subjectId: mongoose.Types.ObjectId;
  defaultTeacherId: mongoose.Types.ObjectId;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SubjectGroupAssignmentSchema = new Schema<ISubjectGroupAssignment>(
  {
    academicYearId: {
      type: Schema.Types.ObjectId,
      ref: "AcademicYear",
      required: true,
    },
    departmentId: {
      type: Schema.Types.ObjectId,
      ref: "Department",
      required: true,
    },
    grade: {
      type: Number,
      enum: [10, 11, 12],
      required: true,
    },
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: "Subject",
      required: true,
    },
    defaultTeacherId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

SubjectGroupAssignmentSchema.index(
  { academicYearId: 1, departmentId: 1, grade: 1, subjectId: 1 },
  { unique: true }
);
SubjectGroupAssignmentSchema.index({ academicYearId: 1, defaultTeacherId: 1 });

export const SubjectGroupAssignment =
  models.SubjectGroupAssignment ||
  model<ISubjectGroupAssignment>(
    "SubjectGroupAssignment",
    SubjectGroupAssignmentSchema
  );
