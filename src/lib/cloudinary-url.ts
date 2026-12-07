/**
 * Client-safe Cloudinary delivery URL transformation helpers.
 * Never embeds secrets and never transforms non-Cloudinary URLs or raw documents (PDF, DOC, etc.).
 */

export interface ImageTransformOptions {
  width?: number;
  height?: number;
  crop?: "fill" | "fit" | "limit" | "scale" | "thumb" | "pad";
  gravity?: "auto" | "face" | "center";
  aspectRatio?: string;
  quality?: "auto" | "auto:good" | "auto:eco" | "auto:best" | number;
  format?: "auto" | "webp" | "avif" | "jpg" | "png";
}

export interface VideoTransformOptions {
  width?: number;
  quality?: "auto" | "auto:good" | "auto:eco";
  format?: "auto" | "mp4" | "webm";
}

const CLOUDINARY_HOST_PATTERN = /^https:\/\/res\.cloudinary\.com\/[^/]+\/(image|video)\/upload\//i;

export function isCloudinaryMediaUrl(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  return CLOUDINARY_HOST_PATTERN.test(url.trim());
}

/**
 * Injects a Cloudinary transformation segment right after `/upload/`
 * (unless transformations are already present in the segment).
 */
function insertCloudinaryTransform(url: string, transformStr: string): string {
  const trimmed = url.trim();
  const match = trimmed.match(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video)\/upload\/)(.*)$/i);
  if (!match) return trimmed;

  const [, prefix, rest] = match;
  // If rest already starts with a version (v12345/) or public_id, insert transform cleanly.
  // If it already starts with known transform flags (f_, q_, w_, c_), avoid duplicating.
  const firstSegment = rest.split("/")[0] || "";
  const alreadyTransformed =
    ! /^v\d+$/.test(firstSegment) &&
    /(?:^|,)(?:f_|q_|w_|h_|c_|ar_|g_|so_)/.test(firstSegment);

  if (alreadyTransformed) {
    return trimmed;
  }

  return `${prefix}${transformStr}/${rest}`;
}

/**
 * Returns an optimized Cloudinary image URL with automatic format & quality (`f_auto,q_auto`)
 * plus optional resize/crop/aspect-ratio parameters.
 * Non-Cloudinary URLs and raw document URLs are returned unchanged.
 */
export function getOptimizedImageUrl(
  url?: string | null,
  options: ImageTransformOptions = {}
): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//i.test(trimmed)) {
    return trimmed;
  }

  const parts: string[] = [];
  if (options.crop) parts.push(`c_${options.crop}`);
  if (options.gravity) parts.push(`g_${options.gravity}`);
  if (options.aspectRatio) parts.push(`ar_${options.aspectRatio}`);
  if (options.width) parts.push(`w_${Math.round(options.width)}`);
  if (options.height) parts.push(`h_${Math.round(options.height)}`);
  parts.push(`f_${options.format || "auto"}`);
  parts.push(`q_${options.quality ?? "auto"}`);

  return insertCloudinaryTransform(trimmed, parts.join(","));
}

/**
 * Returns an optimized square avatar URL with face-aware cropping.
 */
export function getOptimizedAvatarUrl(url?: string | null, size = 160): string {
  return getOptimizedImageUrl(url, {
    width: size,
    height: size,
    crop: "fill",
    gravity: "face",
    quality: "auto",
    format: "auto",
  });
}

/**
 * Returns an optimized Cloudinary video delivery URL (`f_auto,q_auto`).
 * Non-Cloudinary or non-video URLs are returned unchanged.
 */
export function getOptimizedVideoUrl(
  url?: string | null,
  options: VideoTransformOptions = {}
): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!/^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\//i.test(trimmed)) {
    return trimmed;
  }

  const parts: string[] = [];
  if (options.width) parts.push(`c_limit,w_${Math.round(options.width)}`);
  parts.push(`f_${options.format || "auto"}`);
  parts.push(`q_${options.quality || "auto"}`);

  return insertCloudinaryTransform(trimmed, parts.join(","));
}

/**
 * Generates a poster/thumbnail image URL from a Cloudinary video URL.
 */
export function getVideoThumbnailUrl(
  url?: string | null,
  width = 640,
  height = 360
): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!/^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\//i.test(trimmed)) {
    return "";
  }

  const transformed = insertCloudinaryTransform(
    trimmed,
    `so_auto,c_fill,w_${Math.round(width)},h_${Math.round(height)},f_jpg,q_auto`
  );
  return transformed.replace(/\.[a-z0-9]+$/i, ".jpg");
}

/**
 * Checks whether an attachment's MIME type or URL represents an image or video.
 */
export function detectAttachmentMediaKind(
  type?: string | null,
  url?: string | null,
  name?: string | null
): "image" | "video" | "document" {
  const mime = (type || "").toLowerCase();
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";

  const target = `${url || ""} ${name || ""}`.toLowerCase();
  if (/\/image\/upload\//i.test(target) || /\.(png|jpe?g|webp|gif|avif)(?:\?|$)/i.test(target)) {
    return "image";
  }
  if (/\/video\/upload\//i.test(target) || /\.(mp4|webm|mov|m4v|ogg)(?:\?|$)/i.test(target)) {
    return "video";
  }
  return "document";
}
