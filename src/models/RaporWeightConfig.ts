import { Schema, models, model } from "mongoose";

export interface IRaporWeightConfig {
  academicYear: string;
  semester: "Ganjil" | "Genap";
  tugasWeight: number;
  kuisWeight: number;
  ujianWeight: number;
  updatedBy?: Schema.Types.ObjectId | string;
  createdAt: Date;
  updatedAt: Date;
}

const RaporWeightConfigSchema = new Schema<IRaporWeightConfig>(
  {
    academicYear: { type: String, required: true, trim: true },
    semester: { type: String, enum: ["Ganjil", "Genap"], required: true },
    tugasWeight: { type: Number, required: true, min: 0, max: 100 },
    kuisWeight: { type: Number, required: true, min: 0, max: 100 },
    ujianWeight: { type: Number, required: true, min: 0, max: 100 },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

RaporWeightConfigSchema.index(
  { academicYear: 1, semester: 1 },
  { unique: true }
);

export const RaporWeightConfig =
  models.RaporWeightConfig ||
  model<IRaporWeightConfig>("RaporWeightConfig", RaporWeightConfigSchema);
