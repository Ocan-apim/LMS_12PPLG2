"use client";

import {
  detectAttachmentMediaKind,
  getOptimizedImageUrl,
  getOptimizedVideoUrl,
  getVideoThumbnailUrl,
} from "@/lib/cloudinary-url";

interface AttachmentMediaPreviewProps {
  url: string;
  name: string;
  type?: string;
  className?: string;
}

/**
 * Renders inline optimized preview for image and video attachments.
 * Returns null for documents (PDF, DOC, etc.) so existing download UI remains untouched.
 */
export function AttachmentMediaPreview({
  url,
  name,
  type,
  className = "",
}: AttachmentMediaPreviewProps) {
  const kind = detectAttachmentMediaKind(type, url, name);
  if (kind === "document" || !url) return null;

  if (kind === "image") {
    const thumbUrl = getOptimizedImageUrl(url, {
      width: 640,
      crop: "limit",
      quality: "auto",
      format: "auto",
    });

    return (
      <div
        className={`mt-2 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/60 ${className}`}
      >
        <a
          href={getOptimizedImageUrl(url, { quality: "auto", format: "auto" })}
          target="_blank"
          rel="noopener noreferrer"
          className="block"
          title={`Lihat gambar: ${name}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={thumbUrl}
            alt={name}
            loading="lazy"
            className="max-h-56 w-full object-contain bg-slate-100/50"
          />
        </a>
      </div>
    );
  }

  if (kind === "video") {
    const videoUrl = getOptimizedVideoUrl(url, { width: 1280, quality: "auto" });
    const posterUrl = getVideoThumbnailUrl(url, 640, 360) || undefined;

    return (
      <div
        className={`mt-2 overflow-hidden rounded-xl border border-slate-200 bg-black ${className}`}
      >
        <video
          controls
          preload="metadata"
          poster={posterUrl}
          src={videoUrl}
          className="max-h-64 w-full"
        >
          Browser Anda tidak mendukung pemutaran video HTML5.
        </video>
      </div>
    );
  }

  return null;
}
