import mongoose, { Schema, models, model } from "mongoose";

export interface IHomeroomAssignment {
  academicYearId: mongoose.Types.ObjectId;
  academicYear: string;
  classId: mongoose.Types.ObjectId;
  teacherId?: mongoose.Types.ObjectId | null;
  assignedBy?: mongoose.Types.ObjectId | null;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const HomeroomAssignmentSchema = new Schema<IHomeroomAssignment>(
  {
    academicYearId: {
      type: Schema.Types.ObjectId,
      ref: "AcademicYear",
      required: true,
    },
    academicYear: { type: String, required: true, trim: true },
    classId: { type: Schema.Types.ObjectId, ref: "Class", required: true },
    teacherId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    assignedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

HomeroomAssignmentSchema.index(
  { academicYearId: 1, classId: 1 },
  { unique: true }
);
HomeroomAssignmentSchema.index(
  { academicYearId: 1, teacherId: 1 },
  {
    unique: true,
    partialFilterExpression: { teacherId: { $type: "objectId" } },
  }
);

export const HomeroomAssignment =
  models.HomeroomAssignment ||
  model<IHomeroomAssignment>("HomeroomAssignment", HomeroomAssignmentSchema);
