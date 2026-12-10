import mongoose, { Schema, models, model } from "mongoose";

export interface IFinalGrade {
  courseClassId: mongoose.Types.ObjectId;
  studentId: mongoose.Types.ObjectId;
  teacherId: mongoose.Types.ObjectId;
  academicYear?: string;
  quizAverage: number;
  assignmentAverage: number;
  finalGrade: number;
  gradeLetter: string;
  classification: string;
  quizWeight: number;
  assignmentWeight: number;
  gradedQuizCount: number;
  totalQuizCount: number;
  gradedAssignmentCount: number;
  totalAssignmentCount: number;
  hasIncompleteSubmissions: boolean;
  incompleteNote?: string;
  generatedAt: Date;
  generatedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const FinalGradeSchema = new Schema<IFinalGrade>(
  {
    courseClassId: {
      type: Schema.Types.ObjectId,
      ref: "CourseClass",
      required: true,
      index: true,
    },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    teacherId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    academicYear: { type: String, trim: true },
    quizAverage: { type: Number, required: true, min: 0, max: 100 },
    assignmentAverage: { type: Number, required: true, min: 0, max: 100 },
    finalGrade: { type: Number, required: true, min: 0, max: 100 },
    gradeLetter: { type: String, required: true },
    classification: { type: String, required: true },
    quizWeight: { type: Number, required: true, min: 0, max: 100 },
    assignmentWeight: { type: Number, required: true, min: 0, max: 100 },
    gradedQuizCount: { type: Number, default: 0 },
    totalQuizCount: { type: Number, default: 0 },
    gradedAssignmentCount: { type: Number, default: 0 },
    totalAssignmentCount: { type: Number, default: 0 },
    hasIncompleteSubmissions: { type: Boolean, default: false },
    incompleteNote: { type: String, trim: true },
    generatedAt: { type: Date, default: Date.now },
    generatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true }
);

FinalGradeSchema.index({ courseClassId: 1, studentId: 1 }, { unique: true });

export const FinalGrade =
  models.FinalGrade || model<IFinalGrade>("FinalGrade", FinalGradeSchema);
