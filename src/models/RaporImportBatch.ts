import { Schema, models, model } from "mongoose";

export interface IRaporImportBatch {
  academicYear: string;
  semester: "Ganjil" | "Genap";
  rombelId: Schema.Types.ObjectId | string;
  subjectId: Schema.Types.ObjectId | string;
  courseClassId: Schema.Types.ObjectId | string;
  teacherId: Schema.Types.ObjectId | string;
  importedBy: Schema.Types.ObjectId | string;
  fileName: string;
  fileHash: string;
  status: "confirmed" | "replaced";
  acceptedCount: number;
  rejectedCount: number;
  totalStudents: number;
  weightsSnapshot: {
    tugasWeight: number;
    kuisWeight: number;
    ujianWeight: number;
    configuredAt?: Date | null;
  };
  importedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const RaporImportBatchSchema = new Schema<IRaporImportBatch>(
  {
    academicYear: { type: String, required: true, trim: true },
    semester: { type: String, enum: ["Ganjil", "Genap"], required: true },
    rombelId: { type: Schema.Types.ObjectId, ref: "Class", required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: "Subject", required: true },
    courseClassId: {
      type: Schema.Types.ObjectId,
      ref: "CourseClass",
      required: true,
    },
    teacherId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    importedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    fileName: { type: String, required: true },
    fileHash: { type: String, required: true },
    status: {
      type: String,
      enum: ["confirmed", "replaced"],
      default: "confirmed",
    },
    acceptedCount: { type: Number, required: true, default: 0 },
    rejectedCount: { type: Number, required: true, default: 0 },
    totalStudents: { type: Number, required: true, default: 0 },
    weightsSnapshot: {
      tugasWeight: { type: Number, required: true },
      kuisWeight: { type: Number, required: true },
      ujianWeight: { type: Number, required: true },
      configuredAt: { type: Date, default: null },
    },
    importedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

RaporImportBatchSchema.index({
  rombelId: 1,
  academicYear: 1,
  semester: 1,
  subjectId: 1,
  importedAt: -1,
});

export const RaporImportBatch =
  models.RaporImportBatch ||
  model<IRaporImportBatch>("RaporImportBatch", RaporImportBatchSchema);
