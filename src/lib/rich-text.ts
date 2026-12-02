/**
 * Safe rich-text sanitization for Quiz Questions.
 *
 * Allows ONLY basic inline formatting tags:
 *   <b>, <strong>, <i>, <em>, <u>, <br>, <p>
 *
 * Strips all attributes, scripts, styles, event handlers, iframes, SVGs,
 * and all other executable or arbitrary HTML tags.
 */

export const ALLOWED_QUIZ_HTML_TAGS = ["b", "strong", "i", "em", "u", "br", "p"] as const;

const VOID_TAGS = new Set(["br"]);
const ALLOWED_SET = new Set<string>(ALLOWED_QUIZ_HTML_TAGS);

/**
 * Normalizes and sanitizes quiz question text/HTML safely on both server and client.
 * Plain text (including legacy questions without any HTML tags) is preserved verbatim.
 */
export function sanitizeQuizRichText(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  let input = String(raw);
  if (!input) return "";

  // 1. Remove dangerous block elements along with their entire inner content
  input = input.replace(
    /<\s*(script|style|iframe|object|embed|svg|math|noscript|template|textarea|title|head)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    ""
  );
  // Also remove unclosed dangerous tags
  input = input.replace(
    /<\s*\/?\s*(script|style|iframe|object|embed|svg|math|noscript|template|textarea|title|head)\b[^>]*>/gi,
    ""
  );

  // 2. Remove HTML comments
  input = input.replace(/<!--[\s\S]*?-->/g, "");

  // 3. Convert <div> blocks from contentEditable into line breaks / paragraphs
  input = input.replace(/<\s*div\b[^>]*>/gi, "<br>");
  input = input.replace(/<\s*\/\s*div\s*>/gi, "");

  // 4. Filter all remaining tags strictly against the allowlist and strip ALL attributes
  const openStack: string[] = [];
  let output = "";
  let lastIndex = 0;

  const tagRegex = /<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)\s*>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(input)) !== null) {
    // Append text before tag (escape stray angle brackets if any)
    if (match.index > lastIndex) {
      output += input.slice(lastIndex, match.index);
    }
    lastIndex = tagRegex.lastIndex;

    const isClosing = match[1] === "/";
    const tagName = match[2].toLowerCase();

    if (!ALLOWED_SET.has(tagName)) {
      // Disallowed tag: drop the tag itself (dangerous tags had content stripped in step 1)
      continue;
    }

    if (VOID_TAGS.has(tagName)) {
      if (!isClosing) {
        output += `<${tagName}>`;
      }
      continue;
    }

    if (!isClosing) {
      openStack.push(tagName);
      output += `<${tagName}>`;
    } else {
      // Close matching open tag if present on stack
      const idx = openStack.lastIndexOf(tagName);
      if (idx !== -1) {
        while (openStack.length > idx) {
          const popped = openStack.pop()!;
          output += `</${popped}>`;
        }
      }
    }
  }

  if (lastIndex < input.length) {
    output += input.slice(lastIndex);
  }

  // Close any unclosed allowed tags
  while (openStack.length > 0) {
    const popped = openStack.pop()!;
    output += `</${popped}>`;
  }

  // Strip leading redundant <br> produced by empty contentEditable divs
  output = output.replace(/^(?:<br>)+/, "");
  // Collapse excessive trailing <br>
  output = output.replace(/(?:<br>)+$/, "");

  return output.trim();
}

/**
 * Strips all HTML tags and decodes common entities into plain text
 * (used for compact previews such as the "Daftar Soal" card list).
 */
export function stripRichTextToPlain(html: unknown): string {
  if (html === null || html === undefined) return "";
  return String(html)
    .replace(/<\s*br\s*\/?>/gi, " ")
    .replace(/<\/\s*(p|div)\s*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Validates that an image URL is safe (http/https or local /uploads/ path).
 */
export function isSafeQuizImageUrl(url: unknown): boolean {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/uploads/")) {
    return !trimmed.includes("..") && !trimmed.includes("\\");
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
