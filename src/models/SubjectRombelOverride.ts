import mongoose, { Schema, models, model } from "mongoose";

export interface ISubjectRombelOverride {
  groupAssignmentId: mongoose.Types.ObjectId;
  academicYearId: mongoose.Types.ObjectId;
  subjectId: mongoose.Types.ObjectId;
  classId: mongoose.Types.ObjectId;
  teacherId: mongoose.Types.ObjectId;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SubjectRombelOverrideSchema = new Schema<ISubjectRombelOverride>(
  {
    groupAssignmentId: {
      type: Schema.Types.ObjectId,
      ref: "SubjectGroupAssignment",
      required: true,
    },
    academicYearId: {
      type: Schema.Types.ObjectId,
      ref: "AcademicYear",
      required: true,
    },
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: "Subject",
      required: true,
    },
    classId: {
      type: Schema.Types.ObjectId,
      ref: "Class",
      required: true,
    },
    teacherId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

SubjectRombelOverrideSchema.index(
  { groupAssignmentId: 1, classId: 1 },
  { unique: true }
);
SubjectRombelOverrideSchema.index({ academicYearId: 1, teacherId: 1 });

export const SubjectRombelOverride =
  models.SubjectRombelOverride ||
  model<ISubjectRombelOverride>(
    "SubjectRombelOverride",
    SubjectRombelOverrideSchema
  );
