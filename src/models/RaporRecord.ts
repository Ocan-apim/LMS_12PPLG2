import { Schema, models, model } from "mongoose";

export interface IRaporActivityScore {
  activityId: string;
  sourceType: "assignment" | "quiz";
  category: "tugas" | "kuis" | "ujian";
  title: string;
  score: number | null;
}

export interface IRaporRecord {
  academicYear: string;
  semester: "Ganjil" | "Genap";
  rombelId: Schema.Types.ObjectId | string;
  subjectId: Schema.Types.ObjectId | string;
  courseClassId: Schema.Types.ObjectId | string;
  teacherId: Schema.Types.ObjectId | string;
  studentId: Schema.Types.ObjectId | string;
  activities: IRaporActivityScore[];
  tugasAverage: number | null;
  kuisAverage: number | null;
  ujianAverage: number | null;
  finalGrade: number;
  gradeLetter: "A" | "B" | "C" | "D";
  classification: string;
  weightsSnapshot: {
    tugasWeight: number;
    kuisWeight: number;
    ujianWeight: number;
    configuredAt?: Date | null;
  };
  importBatchId: Schema.Types.ObjectId | string;
  importedBy: Schema.Types.ObjectId | string;
  importedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const RaporActivityScoreSchema = new Schema<IRaporActivityScore>(
  {
    activityId: { type: String, required: true },
    sourceType: { type: String, enum: ["assignment", "quiz"], required: true },
    category: {
      type: String,
      enum: ["tugas", "kuis", "ujian"],
      required: true,
    },
    title: { type: String, required: true },
    score: { type: Number, default: null },
  },
  { _id: false }
);

const RaporRecordSchema = new Schema<IRaporRecord>(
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
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    activities: { type: [RaporActivityScoreSchema], default: [] },
    tugasAverage: { type: Number, default: null },
    kuisAverage: { type: Number, default: null },
    ujianAverage: { type: Number, default: null },
    finalGrade: { type: Number, required: true, min: 0, max: 100 },
    gradeLetter: { type: String, enum: ["A", "B", "C", "D"], required: true },
    classification: { type: String, required: true },
    weightsSnapshot: {
      tugasWeight: { type: Number, required: true },
      kuisWeight: { type: Number, required: true },
      ujianWeight: { type: Number, required: true },
      configuredAt: { type: Date, default: null },
    },
    importBatchId: {
      type: Schema.Types.ObjectId,
      ref: "RaporImportBatch",
      required: true,
    },
    importedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    importedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

RaporRecordSchema.index(
  {
    academicYear: 1,
    semester: 1,
    rombelId: 1,
    subjectId: 1,
    studentId: 1,
  },
  { unique: true }
);

RaporRecordSchema.index({ academicYear: 1, semester: 1, subjectId: 1 });
RaporRecordSchema.index({ academicYear: 1, semester: 1, rombelId: 1 });

export const RaporRecord =
  models.RaporRecord ||
  model<IRaporRecord>("RaporRecord", RaporRecordSchema);
