import mongoose, { Schema, models, model } from "mongoose";

export type StudentEnrollmentStatus =
  | "Aktif"
  | "Naik Kelas"
  | "Tinggal Kelas"
  | "Pindah"
  | "Lulus"
  | "Nonaktif";

export type StudentEnrollmentType =
  | "awal"
  | "naik_kelas"
  | "tinggal_kelas"
  | "pindah_jurusan"
  | "pindah_rombel"
  | "mutasi_masuk"
  | "impor";

export interface IStudentEnrollment {
  studentId: mongoose.Types.ObjectId;
  academicYearId: mongoose.Types.ObjectId;
  academicYear: string;
  grade: "10" | "11" | "12";
  departmentId?: mongoose.Types.ObjectId;
  classId: mongoose.Types.ObjectId;
  status: StudentEnrollmentStatus;
  enrollmentType: StudentEnrollmentType;
  previousEnrollmentId?: mongoose.Types.ObjectId | null;
  notes?: string;
  createdBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const StudentEnrollmentSchema = new Schema<IStudentEnrollment>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    academicYearId: {
      type: Schema.Types.ObjectId,
      ref: "AcademicYear",
      required: true,
    },
    academicYear: { type: String, required: true, trim: true },
    grade: { type: String, enum: ["10", "11", "12"], required: true },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department" },
    classId: { type: Schema.Types.ObjectId, ref: "Class", required: true },
    status: {
      type: String,
      enum: [
        "Aktif",
        "Naik Kelas",
        "Tinggal Kelas",
        "Pindah",
        "Lulus",
        "Nonaktif",
      ],
      default: "Aktif",
    },
    enrollmentType: {
      type: String,
      enum: [
        "awal",
        "naik_kelas",
        "tinggal_kelas",
        "pindah_jurusan",
        "pindah_rombel",
        "mutasi_masuk",
        "impor",
      ],
      default: "awal",
    },
    previousEnrollmentId: {
      type: Schema.Types.ObjectId,
      ref: "StudentEnrollment",
      default: null,
    },
    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

StudentEnrollmentSchema.index(
  { studentId: 1, academicYearId: 1 },
  { unique: true }
);
StudentEnrollmentSchema.index({ academicYearId: 1, classId: 1 });
StudentEnrollmentSchema.index({ classId: 1, status: 1 });

export const StudentEnrollment =
  models.StudentEnrollment ||
  model<IStudentEnrollment>("StudentEnrollment", StudentEnrollmentSchema);
