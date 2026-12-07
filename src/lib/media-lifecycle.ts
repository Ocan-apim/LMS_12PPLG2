import mongoose from "mongoose";
import {
  Assignment,
  CourseClass,
  Material,
  MediaAsset,
  Quiz,
  SchoolSetting,
  Submission,
  User,
} from "@/models";
import {
  deleteCloudinaryAsset,
  parseCloudinaryUrl,
} from "@/lib/cloudinary";
import { deleteStoredFile } from "@/lib/storage";
import type { MediaResourceType } from "@/models/MediaAsset";
import type { Role } from "@/types";

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Checks whether a media URL (or Cloudinary publicId) is still referenced
 * by any LMS resource in MongoDB.
 */
export async function isMediaReferencedInDatabase(params: {
  url?: string;
  publicId?: string;
  excludeUserId?: string;
}): Promise<boolean> {
  const { url, publicId, excludeUserId } = params;
  const candidates: string[] = [];
  if (url?.trim()) candidates.push(url.trim());
  if (publicId?.trim()) candidates.push(publicId.trim());
  if (candidates.length === 0) return false;

  const urlRegexes = candidates.map((c) => new RegExp(escapeRegex(c), "i"));

  const userQuery: Record<string, unknown> = {
    photoUrl: { $in: urlRegexes },
  };
  if (excludeUserId && mongoose.Types.ObjectId.isValid(excludeUserId)) {
    userQuery._id = { $ne: excludeUserId };
  }

  const [
    userRef,
    quizRef,
    materialRef,
    assignmentRef,
    submissionRef,
    classRef,
    settingRef,
  ] = await Promise.all([
    User.findOne(userQuery).select("_id").lean(),
    Quiz.findOne({ "questions.imageUrl": { $in: urlRegexes } })
      .select("_id")
      .lean(),
    Material.findOne({
      $or: [
        { fileUrl: { $in: urlRegexes } },
        { "attachments.url": { $in: urlRegexes } },
      ],
    })
      .select("_id")
      .lean(),
    Assignment.findOne({
      $or: [
        { bannerUrl: { $in: urlRegexes } },
        { "attachments.url": { $in: urlRegexes } },
      ],
    })
      .select("_id")
      .lean(),
    Submission.findOne({
      $or: [
        { fileUrl: { $in: urlRegexes } },
        { "attachments.url": { $in: urlRegexes } },
      ],
    })
      .select("_id")
      .lean(),
    CourseClass.findOne({ "sharedFiles.url": { $in: urlRegexes } })
      .select("_id")
      .lean(),
    SchoolSetting.findOne({ logoUrl: { $in: urlRegexes } })
      .select("_id")
      .lean(),
  ]);

  return Boolean(
    userRef ||
      quizRef ||
      materialRef ||
      assignmentRef ||
      submissionRef ||
      classRef ||
      settingRef
  );
}

/**
 * Safely deletes a media asset from Cloudinary/storage and MediaAsset collection
 * ONLY if authorized and no longer referenced in MongoDB.
 */
export async function safeDeleteMediaAsset(params: {
  mediaId?: string;
  publicId?: string;
  url?: string;
  resourceType?: MediaResourceType;
  requesterId: string;
  requesterRole: Role;
  skipOwnershipCheck?: boolean;
}): Promise<{
  deleted: boolean;
  reason?: "not_found" | "forbidden" | "still_referenced" | "storage_failed";
}> {
  const {
    mediaId,
    publicId: inputPublicId,
    url: inputUrl,
    resourceType: inputResourceType,
    requesterId,
    requesterRole,
    skipOwnershipCheck = false,
  } = params;

  let asset = null;
  if (mediaId && mongoose.Types.ObjectId.isValid(mediaId)) {
    asset = await MediaAsset.findById(mediaId).lean<{
      _id: mongoose.Types.ObjectId;
      publicId: string;
      secureUrl: string;
      resourceType: MediaResourceType;
      uploadedBy: mongoose.Types.ObjectId;
      provider: string;
    } | null>();
  } else if (inputPublicId) {
    asset = await MediaAsset.findOne({ publicId: inputPublicId }).lean<{
      _id: mongoose.Types.ObjectId;
      publicId: string;
      secureUrl: string;
      resourceType: MediaResourceType;
      uploadedBy: mongoose.Types.ObjectId;
      provider: string;
    } | null>();
  } else if (inputUrl) {
    asset = await MediaAsset.findOne({ secureUrl: inputUrl }).lean<{
      _id: mongoose.Types.ObjectId;
      publicId: string;
      secureUrl: string;
      resourceType: MediaResourceType;
      uploadedBy: mongoose.Types.ObjectId;
      provider: string;
    } | null>();
  }

  if (
    asset &&
    !skipOwnershipCheck &&
    requesterRole !== "admin" &&
    String(asset.uploadedBy) !== requesterId
  ) {
    return { deleted: false, reason: "forbidden" };
  }

  const targetUrl = asset?.secureUrl || inputUrl || "";
  const parsedCloud = targetUrl ? parseCloudinaryUrl(targetUrl) : null;
  const targetPublicId = asset?.publicId || inputPublicId || parsedCloud?.publicId || "";
  const targetResourceType: MediaResourceType =
    asset?.resourceType || inputResourceType || parsedCloud?.resourceType || "image";

  if (!targetUrl && !targetPublicId) {
    return { deleted: false, reason: "not_found" };
  }

  const stillReferenced = await isMediaReferencedInDatabase({
    url: targetUrl,
    publicId: targetPublicId,
  });

  if (stillReferenced) {
    return { deleted: false, reason: "still_referenced" };
  }

  let storageDeleted = false;
  if (targetPublicId && (asset?.provider === "cloudinary" || targetUrl.includes("res.cloudinary.com/"))) {
    storageDeleted = await deleteCloudinaryAsset(targetPublicId, targetResourceType);
  } else if (targetUrl) {
    storageDeleted = await deleteStoredFile(targetUrl);
  }

  if (!storageDeleted) {
    return { deleted: false, reason: "storage_failed" };
  }

  if (asset?._id) {
    await MediaAsset.deleteOne({ _id: asset._id });
  } else if (targetPublicId) {
    await MediaAsset.deleteMany({ publicId: targetPublicId });
  }

  return { deleted: true };
}
