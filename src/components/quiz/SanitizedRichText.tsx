"use client";

import { useEffect, useRef } from "react";
import { ALLOWED_QUIZ_HTML_TAGS, sanitizeQuizRichText } from "@/lib/rich-text";

interface SanitizedRichTextProps {
  html: string;
  className?: string;
}

const ALLOWED_TAG_SET = new Set<string>(ALLOWED_QUIZ_HTML_TAGS);

/**
 * Renders formatted quiz question HTML safely using:
 * 1. Pre-sanitization via strict server/client allowlist (`sanitizeQuizRichText`)
 * 2. Native Sanitizer API (`Element.prototype.setHTML`) when supported by the browser
 * 3. Safe DOM-node allowlist cloning via `DOMParser` fallback (never raw innerHTML)
 */
export function SanitizedRichText({ html, className = "" }: SanitizedRichTextProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sanitized = sanitizeQuizRichText(html);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    // Preserve plain-text newlines nicely for legacy questions without HTML tags
    const hasHtmlTag = /<(?:b|strong|i|em|u|br|p)\b/i.test(sanitized);
    const normalizedHtml = hasHtmlTag
      ? sanitized
      : sanitized
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/\r?\n/g, "<br>");

    // Prefer native Sanitizer API (`setHTML`) when supported
    const elementWithSetHtml = el as HTMLElement & {
      setHTML?: (
        input: string,
        options?: { sanitizer?: { elements?: string[]; attributes?: string[] } }
      ) => void;
    };

    if ("setHTML" in Element.prototype && typeof elementWithSetHtml.setHTML === "function") {
      try {
        elementWithSetHtml.setHTML(normalizedHtml, {
          sanitizer: {
            elements: [...ALLOWED_QUIZ_HTML_TAGS],
            attributes: [],
          },
        });
        return;
      } catch {
        // Fall through to safe DOM node builder if browser implementation rejects config
      }
    }

    // Fallback: parse with DOMParser and build clean nodes strictly from ALLOWED_TAG_SET
    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(normalizedHtml, "text/html");
    const fragment = document.createDocumentFragment();

    const appendSafeNodes = (source: Node, target: Node) => {
      source.childNodes.forEach((child) => {
        if (child.nodeType === Node.TEXT_NODE) {
          target.appendChild(document.createTextNode(child.textContent || ""));
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          const tag = (child as Element).tagName.toLowerCase();
          if (ALLOWED_TAG_SET.has(tag)) {
            const safeEl = document.createElement(tag);
            if (tag !== "br") {
              appendSafeNodes(child, safeEl);
            }
            target.appendChild(safeEl);
          }
        }
      });
    };

    appendSafeNodes(parsedDoc.body, fragment);
    el.replaceChildren(fragment);
  }, [sanitized]);

  return (
    <div
      ref={containerRef}
      className={`break-words [&_b]:font-bold [&_strong]:font-bold [&_i]:italic [&_em]:italic [&_u]:underline [&_p]:mb-1.5 last:[&_p]:mb-0 ${className}`}
    />
  );
}
