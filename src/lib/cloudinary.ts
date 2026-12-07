import { v2 as cloudinary } from "cloudinary";
import path from "node:path";
import type { MediaCategory, MediaResourceType } from "@/models/MediaAsset";

export interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

const CATEGORY_MAP: Record<string, { category: MediaCategory; folder: string }> = {
  materials: { category: "materials", folder: "learnix/materials" },
  material: { category: "materials", folder: "learnix/materials" },
  assignments: { category: "assignments", folder: "learnix/assignments" },
  assignment: { category: "assignments", folder: "learnix/assignments" },
  submissions: { category: "submissions", folder: "learnix/submissions" },
  submission: { category: "submissions", folder: "learnix/submissions" },
  "class-posts": { category: "class-posts", folder: "learnix/class-posts" },
  classes: { category: "class-posts", folder: "learnix/class-posts" },
  "quiz-images": { category: "quiz-images", folder: "learnix/quiz-images" },
  profiles: { category: "profiles", folder: "learnix/profiles" },
  avatars: { category: "profiles", folder: "learnix/profiles" },
  general: { category: "general", folder: "learnix/general" },
};

const DANGEROUS_EXTS = new Set([
  ".exe",
  ".bat",
  ".cmd",
  ".sh",
  ".php",
  ".phtml",
  ".vbs",
  ".msi",
  ".jar",
  ".ps1",
]);

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
const STRICT_IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const VIDEO_EXTS = new Set([".mp4", ".webm", ".mov", ".m4v", ".ogg"]);
const DOCUMENT_EXTS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".xls",
  ".xlsx",
  ".txt",
  ".csv",
  ".zip",
  ".rar",
]);

export const UPLOAD_LIMITS = {
  PROFILE_IMAGE_BYTES: 5 * 1024 * 1024, // 5 MB
  QUIZ_IMAGE_BYTES: 5 * 1024 * 1024, // 5 MB
  IMAGE_BYTES: 10 * 1024 * 1024, // 10 MB
  VIDEO_BYTES: 100 * 1024 * 1024, // 100 MB
  DOCUMENT_BYTES: 25 * 1024 * 1024, // 25 MB
};

/**
 * Resolves Cloudinary credentials from environment variables (server-side only).
 */
export function getCloudinaryCredentials(): CloudinaryCredentials | null {
  let cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  let apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  let apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (process.env.CLOUDINARY_URL) {
    try {
      const parsed = new URL(process.env.CLOUDINARY_URL.trim());
      cloudName = cloudName || parsed.hostname || parsed.pathname.replace(/^\/+/, "");
      apiKey = apiKey || decodeURIComponent(parsed.username);
      apiSecret = apiSecret || decodeURIComponent(parsed.password);
    } catch {
      // ignore malformed CLOUDINARY_URL
    }
  }

  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }

  return { cloudName, apiKey, apiSecret };
}

export function isCloudinaryConfigured(): boolean {
  return getCloudinaryCredentials() !== null;
}

export function getConfiguredCloudinary() {
  const creds = getCloudinaryCredentials();
  if (!creds) return null;

  cloudinary.config({
    cloud_name: creds.cloudName,
    api_key: creds.apiKey,
    api_secret: creds.apiSecret,
    secure: true,
  });

  return { cloudinary, creds };
}

export function resolveUploadCategory(rawCategory?: string | null): {
  category: MediaCategory;
  folder: string;
} {
  const key = (rawCategory || "general").trim().toLowerCase();
  return CATEGORY_MAP[key] || CATEGORY_MAP.general;
}

export function validateUploadFileDescriptor(params: {
  filename: string;
  mimeType: string;
  size: number;
  category: MediaCategory;
}):
  | { valid: true; resourceType: MediaResourceType; maxBytes: number }
  | { valid: false; message: string } {
  const { filename, mimeType, size, category } = params;
  const ext = path.extname(filename || "").toLowerCase();
  const mime = (mimeType || "").toLowerCase();

  if (!filename || size <= 0) {
    return { valid: false, message: "File tidak valid atau kosong." };
  }

  if (DANGEROUS_EXTS.has(ext)) {
    return {
      valid: false,
      message: "Tipe file yang diunggah tidak diizinkan demi keamanan.",
    };
  }

  // Strict image-only categories (profiles & quiz-images)
  if (category === "profiles" || category === "quiz-images") {
    const isImage =
      STRICT_IMAGE_EXTS.has(ext) ||
      mime === "image/png" ||
      mime === "image/jpeg" ||
      mime === "image/jpg" ||
      mime === "image/webp";

    if (!isImage) {
      return {
        valid: false,
        message: "Format gambar harus berupa PNG, JPG/JPEG, atau WebP.",
      };
    }

    const limit =
      category === "profiles"
        ? UPLOAD_LIMITS.PROFILE_IMAGE_BYTES
        : UPLOAD_LIMITS.QUIZ_IMAGE_BYTES;
    if (size > limit) {
      return {
        valid: false,
        message: "Ukuran gambar melebihi batas maksimum 5 MB.",
      };
    }

    return { valid: true, resourceType: "image", maxBytes: limit };
  }

  // Video detection
  if (mime.startsWith("video/") || VIDEO_EXTS.has(ext)) {
    if (!VIDEO_EXTS.has(ext) && !mime.startsWith("video/")) {
      return { valid: false, message: "Format video tidak didukung." };
    }
    if (size > UPLOAD_LIMITS.VIDEO_BYTES) {
      return {
        valid: false,
        message: "Ukuran video melebihi batas maksimum 100 MB.",
      };
    }
    return {
      valid: true,
      resourceType: "video",
      maxBytes: UPLOAD_LIMITS.VIDEO_BYTES,
    };
  }

  // Image detection
  if (mime.startsWith("image/") || IMAGE_EXTS.has(ext)) {
    if (size > UPLOAD_LIMITS.IMAGE_BYTES) {
      return {
        valid: false,
        message: "Ukuran gambar melebihi batas maksimum 10 MB.",
      };
    }
    return {
      valid: true,
      resourceType: "image",
      maxBytes: UPLOAD_LIMITS.IMAGE_BYTES,
    };
  }

  // Document / raw files (PDF, DOC, DOCX, PPT, XLS, etc.)
  if (
    DOCUMENT_EXTS.has(ext) ||
    mime === "application/pdf" ||
    mime.includes("word") ||
    mime.includes("document") ||
    mime.includes("presentation") ||
    mime.includes("spreadsheet") ||
    mime.startsWith("text/") ||
    ext !== ""
  ) {
    if (size > UPLOAD_LIMITS.DOCUMENT_BYTES) {
      return {
        valid: false,
        message: "Ukuran dokumen melebihi batas maksimum 25 MB.",
      };
    }
    return {
      valid: true,
      resourceType: "raw",
      maxBytes: UPLOAD_LIMITS.DOCUMENT_BYTES,
    };
  }

  return { valid: false, message: "Format file tidak didukung." };
}

export function buildPublicId(filename: string, userId: string): string {
  const baseName = path
    .basename(filename, path.extname(filename))
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 48);
  const shortUser = userId.slice(-6);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${baseName || "file"}_${shortUser}_${Date.now()}_${rand}`;
}

/**
 * Generates a secure Cloudinary direct upload signature using the official SDK.
 * Never exposes CLOUDINARY_API_SECRET.
 */
export function generateCloudinaryUploadSignature(params: {
  folder: string;
  publicId: string;
  resourceType: MediaResourceType;
}) {
  const configured = getConfiguredCloudinary();
  if (!configured) {
    throw new Error("Cloudinary belum dikonfigurasi.");
  }

  const { cloudinary: cld, creds } = configured;
  const timestamp = Math.floor(Date.now() / 1000);

  const paramsToSign: Record<string, string | number> = {
    folder: params.folder,
    public_id: params.publicId,
    timestamp,
  };

  const signature = cld.utils.api_sign_request(paramsToSign, creds.apiSecret);

  return {
    cloudName: creds.cloudName,
    apiKey: creds.apiKey,
    timestamp,
    signature,
    folder: params.folder,
    publicId: params.publicId,
    resourceType: params.resourceType,
    uploadUrl: `https://api.cloudinary.com/v1_1/${creds.cloudName}/${params.resourceType}/upload`,
  };
}

/**
 * Server-side buffer upload using official Cloudinary SDK.
 * Used by legacy server-upload endpoints (/api/upload, /api/guru/quizzes/upload-image)
 * when Cloudinary is configured.
 */
export async function uploadBufferToCloudinary(params: {
  buffer: Buffer;
  filename: string;
  folder: string;
  resourceType?: MediaResourceType | "auto";
  userId?: string;
}): Promise<{
  publicId: string;
  secureUrl: string;
  resourceType: MediaResourceType;
  format?: string;
  bytes: number;
  width?: number;
  height?: number;
  duration?: number;
}> {
  const configured = getConfiguredCloudinary();
  if (!configured) {
    throw new Error("Cloudinary belum dikonfigurasi.");
  }

  const { cloudinary: cld } = configured;
  const publicId = buildPublicId(params.filename, params.userId || "srv");

  const result = await new Promise<{
    public_id: string;
    secure_url: string;
    resource_type: string;
    format?: string;
    bytes: number;
    width?: number;
    height?: number;
    duration?: number;
  }>((resolve, reject) => {
    const stream = cld.uploader.upload_stream(
      {
        folder: params.folder,
        public_id: publicId,
        resource_type: params.resourceType || "auto",
      },
      (err, res) => {
        if (err || !res) {
          reject(err || new Error("Gagal upload ke Cloudinary"));
          return;
        }
        resolve(res);
      }
    );
    stream.end(params.buffer);
  });

  const normalizedType: MediaResourceType =
    result.resource_type === "video"
      ? "video"
      : result.resource_type === "raw"
        ? "raw"
        : "image";

  return {
    publicId: result.public_id,
    secureUrl: result.secure_url,
    resourceType: normalizedType,
    format: result.format,
    bytes: result.bytes || params.buffer.length,
    width: result.width,
    height: result.height,
    duration: result.duration,
  };
}

/**
 * Parses a Cloudinary delivery URL into { publicId, resourceType }.
 * Handles optional transformations and version segments cleanly.
 */
export function parseCloudinaryUrl(url: string): {
  publicId: string;
  resourceType: MediaResourceType;
} | null {
  if (!url || !url.includes("res.cloudinary.com/")) return null;
  try {
    const parsed = new URL(url.trim());
    const match = parsed.pathname.match(/^\/[^/]+\/(image|video|raw)\/upload\/(.*)$/i);
    if (!match) return null;

    const resourceType = match[1].toLowerCase() as MediaResourceType;
    let rest = match[2];

    // Strip any transformation segments before v12345/ or folder/
    const parts = rest.split("/");
    while (
      parts.length > 1 &&
      !/^v\d+$/.test(parts[0]) &&
      /(?:^|,)(?:f_|q_|w_|h_|c_|ar_|g_|so_|dpr_)/.test(parts[0])
    ) {
      parts.shift();
    }
    if (parts.length > 1 && /^v\d+$/.test(parts[0])) {
      parts.shift();
    }

    rest = parts.join("/");
    // For raw files, Cloudinary public_id often retains extension; for image/video, strip extension
    const publicId =
      resourceType === "raw" ? rest : rest.replace(/\.[^/.]+$/, "");
    if (!publicId) return null;

    return { publicId, resourceType };
  } catch {
    return null;
  }
}

/**
 * Deletes an asset from Cloudinary using the official SDK with the proper resource_type.
 */
export async function deleteCloudinaryAsset(
  publicId: string,
  resourceType: MediaResourceType = "image"
): Promise<boolean> {
  const configured = getConfiguredCloudinary();
  if (!configured) return false;

  try {
    const res = await configured.cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
      invalidate: true,
    });
    return res?.result === "ok" || res?.result === "not found";
  } catch {
    return false;
  }
}
