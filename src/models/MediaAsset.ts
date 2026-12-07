import mongoose, { Schema, models, model } from "mongoose";

export type MediaResourceType = "image" | "video" | "raw";

export type MediaCategory =
  | "materials"
  | "assignments"
  | "submissions"
  | "class-posts"
  | "quiz-images"
  | "profiles"
  | "general";

export interface IMediaAsset {
  publicId: string;
  secureUrl: string;
  resourceType: MediaResourceType;
  format?: string;
  bytes: number;
  originalFilename: string;
  mimeType?: string;
  width?: number;
  height?: number;
  duration?: number;
  category: MediaCategory;
  folder: string;
  entityType?: string;
  entityId?: string;
  uploadedBy: mongoose.Types.ObjectId;
  provider: "cloudinary" | "local" | "supabase";
  createdAt: Date;
  updatedAt: Date;
}

const MediaAssetSchema = new Schema<IMediaAsset>(
  {
    publicId: { type: String, required: true, unique: true, trim: true },
    secureUrl: { type: String, required: true, trim: true },
    resourceType: {
      type: String,
      enum: ["image", "video", "raw"],
      required: true,
      default: "image",
    },
    format: { type: String, trim: true },
    bytes: { type: Number, required: true, default: 0 },
    originalFilename: { type: String, required: true, trim: true },
    mimeType: { type: String, trim: true },
    width: { type: Number },
    height: { type: Number },
    duration: { type: Number },
    category: {
      type: String,
      enum: [
        "materials",
        "assignments",
        "submissions",
        "class-posts",
        "quiz-images",
        "profiles",
        "general",
      ],
      required: true,
      default: "general",
    },
    folder: { type: String, required: true, trim: true },
    entityType: { type: String, trim: true },
    entityId: { type: String, trim: true },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    provider: {
      type: String,
      enum: ["cloudinary", "local", "supabase"],
      default: "cloudinary",
    },
  },
  { timestamps: true }
);

MediaAssetSchema.index({ uploadedBy: 1, createdAt: -1 });
MediaAssetSchema.index({ category: 1, entityId: 1 });
MediaAssetSchema.index({ secureUrl: 1 });

export const MediaAsset =
  models.MediaAsset || model<IMediaAsset>("MediaAsset", MediaAssetSchema);
