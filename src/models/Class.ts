import mongoose, { Schema, models, model } from "mongoose";

export interface IClass {
  name: string;
  grade: string;
  departmentId?: mongoose.Types.ObjectId;
  parallelNumber?: number;
  academicYear: string;
  homeroomTeacherId?: mongoose.Types.ObjectId;
  studentIds: mongoose.Types.ObjectId[];
  maxCapacity: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ClassSchema = new Schema<IClass>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    grade: { type: String, required: true, enum: ["10", "11", "12"], trim: true },
    departmentId: { type: Schema.Types.ObjectId, ref: "Department" },
    parallelNumber: { type: Number, default: 1 },
    academicYear: { type: String, required: true, trim: true },
    homeroomTeacherId: { type: Schema.Types.ObjectId, ref: "User" },
    studentIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
    maxCapacity: { type: Number, default: 36 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

ClassSchema.index({ homeroomTeacherId: 1, isActive: 1 });
ClassSchema.index(
  { homeroomTeacherId: 1 },
  {
    name: "unique_active_homeroom_teacher",
    unique: true,
    partialFilterExpression: {
      isActive: true,
      homeroomTeacherId: { $type: "objectId" },
    },
  }
);

export const ClassModel =
  models.Class || model<IClass>("Class", ClassSchema);

let homeroomIndexReadyPromise: Promise<void> | null = null;

/**
 * Ensures the partial unique index `unique_active_homeroom_teacher` exists on
 * the `classes` collection so two active rombels can never share the same
 * `homeroomTeacherId`, while archived (`isActive: false`) and unassigned
 * rombels remain unrestricted.
 */
export async function ensureClassHomeroomTeacherIndex(): Promise<void> {
  if (!homeroomIndexReadyPromise) {
    homeroomIndexReadyPromise = (async () => {
      try {
        const collection = ClassModel.collection;
        const indexes = await collection.indexes();
        const existingIdx = indexes.find(
          (idx) => idx.name === "unique_active_homeroom_teacher"
        );

        if (!existingIdx) {
          await collection.createIndex(
            { homeroomTeacherId: 1 },
            {
              name: "unique_active_homeroom_teacher",
              unique: true,
              partialFilterExpression: {
                isActive: true,
                homeroomTeacherId: { $type: "objectId" },
              },
            }
          );
        }
      } catch (err) {
        homeroomIndexReadyPromise = null;
        throw err;
      }
    })();
  }
  return homeroomIndexReadyPromise;
}
