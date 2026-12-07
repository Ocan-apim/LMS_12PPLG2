import path from "node:path";
import { writeFile, mkdir, unlink } from "node:fs/promises";
import {
  deleteCloudinaryAsset,
  isCloudinaryConfigured,
  parseCloudinaryUrl,
  resolveUploadCategory,
  uploadBufferToCloudinary,
} from "@/lib/cloudinary";
import type { MediaResourceType } from "@/models/MediaAsset";

export interface UploadFileOptions {
  buffer: Buffer;
  filename: string;
  folder: string;
  mimeType: string;
  userId?: string;
}

export interface UploadResult {
  url: string;
  name: string;
  size: number;
  type: string;
  provider: "local" | "cloudinary" | "supabase";
  publicId?: string;
  resourceType?: MediaResourceType;
  format?: string;
  width?: number;
  height?: number;
  duration?: number;
}

/**
 * Uploads a file using external persistent storage (Cloudinary or Supabase Storage)
 * when configured, or local filesystem when running in local development.
 *
 * Prevents Vercel serverless filesystem write errors (ENOENT /var/task/public/uploads).
 */
export async function uploadFile(options: UploadFileOptions): Promise<UploadResult> {
  const { buffer, filename, folder, mimeType, userId } = options;

  const isVercel = Boolean(process.env.VERCEL || process.env.NOW_REGION);
  const isProduction = process.env.NODE_ENV === "production" || isVercel;

  // 1. Try Cloudinary via official SDK if credentials are present
  if (isCloudinaryConfigured()) {
    const resolved = resolveUploadCategory(folder);
    const cloudRes = await uploadBufferToCloudinary({
      buffer,
      filename,
      folder: resolved.folder,
      resourceType: "auto",
      userId,
    });
    return {
      url: cloudRes.secureUrl,
      name: filename,
      size: cloudRes.bytes,
      type: mimeType,
      provider: "cloudinary",
      publicId: cloudRes.publicId,
      resourceType: cloudRes.resourceType,
      format: cloudRes.format,
      width: cloudRes.width,
      height: cloudRes.height,
      duration: cloudRes.duration,
    };
  }

  // 2. Try Supabase Storage if credentials are present
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabaseBucket = process.env.SUPABASE_STORAGE_BUCKET || "uploads";

  if (supabaseUrl && supabaseKey) {
    return uploadToSupabase({
      buffer,
      filename,
      folder,
      mimeType,
      supabaseUrl,
      supabaseKey,
      bucket: supabaseBucket,
    });
  }

  // 3. In production or Vercel environment without external cloud storage credentials:
  // Refuse to write to serverless filesystem to prevent ENOENT crashes.
  if (isProduction || isVercel) {
    throw new Error(
      "Penyimpanan eksternal (Cloudinary atau Supabase) belum dikonfigurasi di lingkungan production. Harap atur kredensial CLOUDINARY_* atau SUPABASE_* pada environment variables Vercel."
    );
  }

  // 4. Local development fallback: Store in public/uploads/
  const originalName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  const timestamp = Date.now();
  const safeFilename = `${timestamp}_${originalName}`;
  const uploadsDir = path.join(process.cwd(), "public", "uploads", folder);

  await mkdir(uploadsDir, { recursive: true });
  const filePath = path.join(uploadsDir, safeFilename);
  await writeFile(filePath, buffer);

  const relativeUrl = `/uploads/${folder}/${safeFilename}`;

  return {
    url: relativeUrl,
    name: filename,
    size: buffer.length,
    type: mimeType,
    provider: "local",
  };
}

/**
 * Upload to Supabase Storage using standard REST API (no external npm dependencies required)
 */
async function uploadToSupabase(params: {
  buffer: Buffer;
  filename: string;
  folder: string;
  mimeType: string;
  supabaseUrl: string;
  supabaseKey: string;
  bucket: string;
}): Promise<UploadResult> {
  const { buffer, filename, folder, mimeType, supabaseUrl, supabaseKey, bucket } = params;

  const originalName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  const safePath = `${folder}/${Date.now()}_${originalName}`;
  const normalizedBase = supabaseUrl.replace(/\/+$/, "");
  const uploadEndpoint = `${normalizedBase}/storage/v1/object/${bucket}/${safePath}`;

  const response = await fetch(uploadEndpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${supabaseKey}`,
      apikey: supabaseKey,
      "Content-Type": mimeType,
      "x-upsert": "true",
    },
    body: new Uint8Array(buffer),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Supabase Storage Error: ${errText || response.statusText}`);
  }

  const publicUrl = `${normalizedBase}/storage/v1/object/public/${bucket}/${safePath}`;

  return {
    url: publicUrl,
    name: filename,
    size: buffer.length,
    type: mimeType,
    provider: "supabase",
  };
}

/**
 * Best-effort deletion of a stored file across Cloudinary, Supabase Storage, or local dev disk.
 * Never throws on missing files or misconfigured credentials; returns true if deleted.
 */
export async function deleteStoredFile(url: string): Promise<boolean> {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();

  // 1. Local development upload (/uploads/<folder>/<file>)
  if (trimmed.startsWith("/uploads/")) {
    const isVercel = Boolean(process.env.VERCEL || process.env.NOW_REGION);
    if (isVercel || trimmed.includes("..") || trimmed.includes("\\")) {
      return false;
    }
    try {
      const relative = trimmed.replace(/^\/+/, "");
      const absolutePath = path.join(process.cwd(), "public", relative);
      const uploadsRoot = path.join(process.cwd(), "public", "uploads");
      if (!absolutePath.startsWith(uploadsRoot)) return false;
      await unlink(absolutePath);
      return true;
    } catch {
      return false;
    }
  }

  // 2. Cloudinary asset (supports image, video, and raw resource types)
  if (trimmed.includes("res.cloudinary.com/")) {
    const parsed = parseCloudinaryUrl(trimmed);
    if (!parsed) return false;
    return deleteCloudinaryAsset(parsed.publicId, parsed.resourceType);
  }

  // 3. Supabase Storage public URL
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabaseBucket = process.env.SUPABASE_STORAGE_BUCKET || "uploads";

  if (supabaseUrl && supabaseKey) {
    const normalizedBase = supabaseUrl.replace(/\/+$/, "");
    const prefix = `${normalizedBase}/storage/v1/object/public/${supabaseBucket}/`;
    if (trimmed.startsWith(prefix)) {
      try {
        const objectPath = trimmed.slice(prefix.length);
        const deleteEndpoint = `${normalizedBase}/storage/v1/object/${supabaseBucket}/${objectPath}`;
        const res = await fetch(deleteEndpoint, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${supabaseKey}`,
            apikey: supabaseKey,
          },
        });
        return res.ok;
      } catch {
        return false;
      }
    }
  }

  return false;
}
