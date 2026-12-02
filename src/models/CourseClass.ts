import mongoose, { Schema, models, model } from "mongoose";

export type EnrollmentMethod = "rombel" | "invitation";

export interface ICourseClass {
  name: string; // e.g. "Basis Data", "Pemrograman Web"
  code: string; // e.g. "QRV26", "87GH2"
  password?: string; // e.g. "basisdata123" (required for invitation method, empty for rombel method)
  enrollmentMethod?: EnrollmentMethod;
  teacherId: mongoose.Types.ObjectId;
  description?: string;
  classRombelId?: mongoose.Types.ObjectId; // e.g. 10 PPLG 1
  assignedRombelIds?: mongoose.Types.ObjectId[]; // e.g. [10 PPLG 1, 11 PPLG 2]
  subjectId?: mongoose.Types.ObjectId;
  academicYear: string;
  bannerColor: string;
  studentIds: mongoose.Types.ObjectId[];
  sharedFiles: Array<{
    name: string;
    url: string;
    type: string;
    size: string;
    uploadedAt: Date;
  }>;
  isActive: boolean;
  isArchived?: boolean;
  archivedAt?: Date | null;
  archivedBy?: mongoose.Types.ObjectId | null;
  archivedReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const CourseClassSchema = new Schema<ICourseClass>(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    password: { type: String, default: "", trim: true },
    enrollmentMethod: {
      type: String,
      enum: ["rombel", "invitation"],
      default: "invitation",
    },
    teacherId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    description: { type: String, trim: true },
    classRombelId: { type: Schema.Types.ObjectId, ref: "Class" },
    assignedRombelIds: [{ type: Schema.Types.ObjectId, ref: "Class" }],
    subjectId: { type: Schema.Types.ObjectId, ref: "Subject" },
    academicYear: { type: String, default: "2024/2025 - Genap" },
    bannerColor: { type: String, default: "blue" },
    studentIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
    sharedFiles: [
      {
        name: { type: String, required: true },
        url: { type: String, required: true },
        type: { type: String, default: "document" },
        size: { type: String, default: "1.2 MB" },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    isActive: { type: Boolean, default: true },
    isArchived: { type: Boolean, default: false },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    archivedReason: { type: String, trim: true },
  },
  { timestamps: true }
);

CourseClassSchema.index({ teacherId: 1, isActive: 1 });
CourseClassSchema.index({ teacherId: 1, isArchived: 1 });
CourseClassSchema.index({ studentIds: 1, isActive: 1 });
CourseClassSchema.index({ classRombelId: 1, isActive: 1 });
CourseClassSchema.index({ assignedRombelIds: 1, isActive: 1 });
CourseClassSchema.index({ isArchived: 1, isActive: 1 });

export const CourseClass =
  models.CourseClass || model<ICourseClass>("CourseClass", CourseClassSchema);

