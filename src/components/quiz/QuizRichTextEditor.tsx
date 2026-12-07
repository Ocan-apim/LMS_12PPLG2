"use client";

import { useEffect, useRef, useState } from "react";
import { getOptimizedImageUrl } from "@/lib/cloudinary-url";
import {
  Bold,
  Italic,
  Underline,
  Image as ImageIcon,
  Loader2,
  Trash2,
} from "lucide-react";
import { sanitizeQuizRichText } from "@/lib/rich-text";

interface QuizRichTextEditorProps {
  /** Unique identifier of the currently active question (triggers editor sync on switch) */
  questionKey: string;
  value: string;
  onChange: (sanitizedHtml: string) => void;
  imageUrl?: string;
  uploadingImage?: boolean;
  onSelectImageFile: (file: File) => void;
  onRemoveImage: () => void;
  placeholder?: string;
}

/**
 * Lightweight rich-text editor for Guru Quiz questions supporting:
 * - Bold (B), Italic (I), Underline (U) with selection & cursor preservation
 * - Sanitized HTML output (only <b>, <strong>, <i>, <em>, <u>, <br>, <p>)
 * - Clean plain-text paste handling
 * - Integrated "Tambah Gambar" image picker, preview, and removal
 */
export function QuizRichTextEditor({
  questionKey,
  value,
  onChange,
  imageUrl,
  uploadingImage = false,
  onSelectImageFile,
  onRemoveImage,
  placeholder = "Ketik pertanyaan Anda di sini...",
}: QuizRichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const lastSyncedKeyRef = useRef<string>("");
  const lastEmittedValueRef = useRef<string>("");

  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
  });

  // Sync DOM content when switching between questions or when value changes externally (e.g. Word import)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;

    const sanitizedIncoming = sanitizeQuizRichText(value);
    const keyChanged = lastSyncedKeyRef.current !== questionKey;
    const externalChange = sanitizedIncoming !== lastEmittedValueRef.current;

    if (keyChanged || externalChange) {
      lastSyncedKeyRef.current = questionKey;
      lastEmittedValueRef.current = sanitizedIncoming;

      const hasHtmlTag = /<(?:b|strong|i|em|u|br|p)\b/i.test(sanitizedIncoming);
      const displayHtml = hasHtmlTag
        ? sanitizedIncoming
        : sanitizedIncoming
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/\r?\n/g, "<br>");

      // Build sanitized DOM nodes via DOMParser instead of raw innerHTML
      const parser = new DOMParser();
      const doc = parser.parseFromString(displayHtml, "text/html");
      const frag = document.createDocumentFragment();
      const allowed = new Set(["b", "strong", "i", "em", "u", "br", "p"]);

      const cloneSafe = (src: Node, dst: Node) => {
        src.childNodes.forEach((child) => {
          if (child.nodeType === Node.TEXT_NODE) {
            dst.appendChild(document.createTextNode(child.textContent || ""));
          } else if (child.nodeType === Node.ELEMENT_NODE) {
            const tag = (child as Element).tagName.toLowerCase();
            if (allowed.has(tag)) {
              const node = document.createElement(tag);
              if (tag !== "br") cloneSafe(child, node);
              dst.appendChild(node);
            }
          }
        });
      };

      cloneSafe(doc.body, frag);
      el.replaceChildren(frag);
    }
  }, [questionKey, value]);

  const refreshFormatState = () => {
    if (typeof document === "undefined") return;
    const el = editorRef.current;
    const selection = window.getSelection();
    if (!el || !selection || selection.rangeCount === 0) return;
    if (!el.contains(selection.anchorNode)) return;

    try {
      setActiveFormats({
        bold: document.queryCommandState("bold"),
        italic: document.queryCommandState("italic"),
        underline: document.queryCommandState("underline"),
      });
    } catch {
      // ignore unsupported queryCommandState errors
    }
  };

  useEffect(() => {
    const onSelChange = () => refreshFormatState();
    document.addEventListener("selectionchange", onSelChange);
    return () => document.removeEventListener("selectionchange", onSelChange);
  }, []);

  const emitCurrentValue = () => {
    const el = editorRef.current;
    if (!el) return;
    const sanitized = sanitizeQuizRichText(el.innerHTML);
    lastEmittedValueRef.current = sanitized;
    onChange(sanitized);
  };

  /**
   * Apply bold/italic/underline while preserving exact text selection & cursor position.
   * Calling e.preventDefault() on mouseDown stops the button from stealing focus from contentEditable.
   */
  const handleFormatCommand = (
    e: React.MouseEvent<HTMLButtonElement>,
    command: "bold" | "italic" | "underline"
  ) => {
    e.preventDefault();
    const el = editorRef.current;
    if (!el) return;

    // Ensure editor has focus if user clicked toolbar before focusing editor
    if (document.activeElement !== el) {
      el.focus();
    }

    document.execCommand(command, false);
    emitCurrentValue();
    refreshFormatState();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const plainText = e.clipboardData.getData("text/plain");
    if (!plainText) return;
    document.execCommand("insertText", false, plainText);
    emitCurrentValue();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      const lower = e.key.toLowerCase();
      if (lower === "b" || lower === "i" || lower === "u") {
        e.preventDefault();
        const cmd = lower === "b" ? "bold" : lower === "i" ? "italic" : "underline";
        document.execCommand(cmd, false);
        emitCurrentValue();
        refreshFormatState();
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectImageFile(file);
    }
    if (imageInputRef.current) {
      imageInputRef.current.value = "";
    }
  };

  const isEmpty = !sanitizeQuizRichText(value);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      {/* Toolbar: B, I, U, and Tambah Gambar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-2 text-slate-600">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onMouseDown={(e) => handleFormatCommand(e, "bold")}
            aria-pressed={activeFormats.bold}
            className={`p-1.5 rounded-lg transition cursor-pointer ${
              activeFormats.bold
                ? "bg-blue-100 text-blue-700 ring-1 ring-blue-300"
                : "hover:bg-slate-200/70 text-slate-700"
            }`}
            title="Bold (Ctrl+B)"
          >
            <Bold className="size-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => handleFormatCommand(e, "italic")}
            aria-pressed={activeFormats.italic}
            className={`p-1.5 rounded-lg transition cursor-pointer ${
              activeFormats.italic
                ? "bg-blue-100 text-blue-700 ring-1 ring-blue-300"
                : "hover:bg-slate-200/70 text-slate-700"
            }`}
            title="Italic (Ctrl+I)"
          >
            <Italic className="size-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => handleFormatCommand(e, "underline")}
            aria-pressed={activeFormats.underline}
            className={`p-1.5 rounded-lg transition cursor-pointer ${
              activeFormats.underline
                ? "bg-blue-100 text-blue-700 ring-1 ring-blue-300"
                : "hover:bg-slate-200/70 text-slate-700"
            }`}
            title="Underline (Ctrl+U)"
          >
            <Underline className="size-3.5" />
          </button>
        </div>

        <div>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleFileChange}
          />
          <button
            type="button"
            disabled={uploadingImage}
            onClick={() => imageInputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 transition disabled:opacity-50 cursor-pointer"
          >
            {uploadingImage ? (
              <>
                <Loader2 className="size-3.5 animate-spin text-blue-600" />
                <span>Mengunggah...</span>
              </>
            ) : (
              <>
                <ImageIcon className="size-3.5" />
                <span>{imageUrl ? "Ganti Gambar" : "Tambah Gambar"}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Rich-Text Editable Question Area */}
      <div className="relative">
        {isEmpty && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-4 text-xs text-slate-400 select-none"
          >
            {placeholder}
          </span>
        )}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Teks Pertanyaan Soal"
          onInput={emitCurrentValue}
          onBlur={emitCurrentValue}
          onKeyUp={refreshFormatState}
          onMouseUp={refreshFormatState}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          className="min-h-[120px] w-full p-4 text-xs leading-relaxed text-slate-800 focus:outline-none [&_b]:font-bold [&_strong]:font-bold [&_i]:italic [&_em]:italic [&_u]:underline"
        />
      </div>

      {/* Uploaded Question Image Preview */}
      {imageUrl && (
        <div className="border-t border-slate-100 bg-slate-50/50 p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-600">
              Lampiran Gambar Soal
            </span>
            <button
              type="button"
              onClick={onRemoveImage}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-100 transition cursor-pointer"
            >
              <Trash2 className="size-3" />
              <span>Hapus Gambar</span>
            </button>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
            <img
              src={getOptimizedImageUrl(imageUrl, { width: 800, crop: "limit" })}
              alt="Pratinjau Gambar Soal"
              className="max-h-64 w-auto mx-auto object-contain rounded-lg"
            />
          </div>
        </div>
      )}
    </div>
  );
}
