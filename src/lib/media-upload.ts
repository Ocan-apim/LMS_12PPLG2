"use client";

export type UploadCategory =
  | "materials"
  | "assignments"
  | "assignment"
  | "submissions"
  | "class-posts"
  | "classes"
  | "quiz-images"
  | "profiles"
  | "avatars"
  | "general";

export interface UploadedMediaResult {
  url: string;
  name: string;
  type: string;
  size: string;
  bytes?: number;
  publicId?: string;
  resourceType?: "image" | "video" | "raw";
  format?: string;
  width?: number;
  height?: number;
  duration?: number;
  provider: "cloudinary" | "local" | "supabase";
}

export interface UploadMediaOptions {
  file: File;
  category: UploadCategory;
  entityId?: string;
  courseClassId?: string;
  quizId?: string;
}

/**
 * Uploads a file using signed direct upload to Cloudinary when configured,
 * or falls back seamlessly to /api/upload in local development.
 */
export async function uploadMediaFile(
  options: UploadMediaOptions
): Promise<UploadedMediaResult> {
  const { file, category, entityId, courseClassId, quizId } = options;

  // 1. Request upload authorization & signature from backend
  const sigRes = await fetch("/api/media/signature", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
      size: file.size,
      category,
      entityId,
      courseClassId,
      quizId,
    }),
  });

  const sigJson = await sigRes.json();
  if (!sigRes.ok || !sigJson.success || !sigJson.data) {
    throw new Error(sigJson.message || "Gagal mendapatkan izin unggah file.");
  }

  const sigData = sigJson.data;

  // 2. Local development fallback (when Cloudinary env vars are not set)
  if (sigData.mode === "local") {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("entityType", category);
    if (entityId) formData.append("entityId", entityId);

    const fallbackRes = await fetch(sigData.fallbackUrl || "/api/upload", {
      method: "POST",
      body: formData,
    });
    const fallbackJson = await fallbackRes.json();
    if (!fallbackRes.ok || !fallbackJson.success || !fallbackJson.data?.url) {
      throw new Error(fallbackJson.message || "Gagal mengunggah file.");
    }

    return {
      url: fallbackJson.data.url,
      name: fallbackJson.data.name || file.name,
      type: fallbackJson.data.type || file.type || "application/octet-stream",
      size: fallbackJson.data.size || "0 Bytes",
      bytes: fallbackJson.data.bytes,
      publicId: fallbackJson.data.publicId,
      resourceType: fallbackJson.data.resourceType,
      format: fallbackJson.data.format,
      width: fallbackJson.data.width,
      height: fallbackJson.data.height,
      duration: fallbackJson.data.duration,
      provider: fallbackJson.data.provider || "local",
    };
  }

  // 3. Direct upload to Cloudinary from browser
  const cloudForm = new FormData();
  cloudForm.append("file", file);
  cloudForm.append("api_key", String(sigData.apiKey));
  cloudForm.append("timestamp", String(sigData.timestamp));
  cloudForm.append("signature", String(sigData.signature));
  cloudForm.append("folder", String(sigData.folder));
  cloudForm.append("public_id", String(sigData.publicId));

  const cloudRes = await fetch(String(sigData.uploadUrl), {
    method: "POST",
    body: cloudForm,
  });

  const cloudJson = await cloudRes.json().catch(() => ({}));
  if (!cloudRes.ok || !cloudJson.secure_url) {
    const errMsg =
      cloudJson?.error?.message || "Gagal mengunggah file ke Cloudinary.";
    throw new Error(errMsg);
  }

  // 4. Register Cloudinary metadata in MongoDB
  const regRes = await fetch("/api/media/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      publicId: cloudJson.public_id,
      secureUrl: cloudJson.secure_url,
      resourceType: cloudJson.resource_type || sigData.resourceType,
      format: cloudJson.format,
      bytes: cloudJson.bytes ?? file.size,
      originalFilename: file.name,
      mimeType: file.type || "application/octet-stream",
      width: cloudJson.width,
      height: cloudJson.height,
      duration: cloudJson.duration,
      category: sigData.category || category,
      entityId,
    }),
  });

  const regJson = await regRes.json();
  if (!regRes.ok || !regJson.success || !regJson.data?.url) {
    throw new Error(
      regJson.message || "Gagal menyimpan metadata media ke server."
    );
  }

  return {
    url: regJson.data.url,
    name: regJson.data.name || file.name,
    type: regJson.data.type || file.type || "application/octet-stream",
    size: regJson.data.size || "0 Bytes",
    bytes: regJson.data.bytes,
    publicId: regJson.data.publicId,
    resourceType: regJson.data.resourceType,
    format: regJson.data.format,
    width: regJson.data.width,
    height: regJson.data.height,
    duration: regJson.data.duration,
    provider: "cloudinary",
  };
}

/**
 * Safely deletes an uploaded media asset via DELETE /api/media.
 */
export async function deleteMediaAsset(params: {
  url?: string;
  publicId?: string;
}): Promise<boolean> {
  if (!params.url && !params.publicId) return false;
  try {
    const res = await fetch("/api/media", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    const json = await res.json().catch(() => ({}));
    return Boolean(res.ok && json.success && json.deleted);
  } catch {
    return false;
  }
}
