import { normalizeImageUrl, normalizeLinkUrl, parseImageDimension } from "@/lib/richTextUrls";
import { toImageSrc } from "@/lib/imageUrl";

export function toSummaryHtml(value: string): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";

  if (looksLikeHtml(raw)) {
    return imageLinksToImages(sanitizeSummaryHtml(raw));
  }

  const blocks = raw
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n+/)
    .map((block) => block.trim())
    .filter(Boolean);

  if (blocks.length === 0) return "";

  return blocks.map(renderBlock).join("");
}

// Detects genuine, already-rendered HTML (from Tiptap's own getHTML(), or
// from a previous run through this same function) so it isn't re-run
// through markdown conversion. Every value this app ever produces starts
// with a real block-level tag (<p>, <h1-6>, <ul>, <ol>, <blockquote>), so
// anchoring to the start of the string is both sufficient and necessary:
// the previous unanchored /<\/?[a-z][\s\S]*>/i check matched a "<" and a
// later ">" ANYWHERE in the string, so plain markdown text that merely
// mentioned something like "a<b" or "<div>" mid-sentence (comparisons,
// code, HTML examples) was misidentified as pre-rendered HTML and skipped
// markdown conversion entirely — leaving literal **bold**/- lists/# headings
// on screen instead of rendering them.
function looksLikeHtml(value: string): boolean {
  return /^<\/?[a-z][a-z0-9]*(\s[^>]*)?>/i.test(value);
}

const STRUCTURAL_TAGS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "strong", "em", "blockquote", "br"]);

function decodeAttr(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function readAttr(attrs: string, name: string): string | null {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(attrs);
  if (!match) return null;
  return decodeAttr(match[1] ?? match[2] ?? "");
}

// Allowlist sanitizer. Structural tags lose every attribute; <a> and <img> are
// rebuilt from scratch with only validated values, so no handler, style or
// unexpected URL scheme can survive.
function sanitizeSummaryHtml(value: string): string {
  const withoutDangerousBlocks = value.replace(/<(script|style|iframe|object|embed|form)[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  return withoutDangerousBlocks.replace(/<(\/?)([a-z][a-z0-9]*)\b([^>]*)>/gi, (_tag: string, slash: string, rawName: string, attrs: string) => {
    const name = rawName.toLowerCase();
    if (STRUCTURAL_TAGS.has(name)) return `<${slash}${name}>`;

    if (name === "a") {
      if (slash) return "</a>";
      const href = normalizeLinkUrl(readAttr(attrs, "href"));
      return href
        ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer nofollow">`
        : "<a>";
    }

    if (name === "img") {
      if (slash) return "";
      const src = normalizeImageUrl(readAttr(attrs, "src"));
      if (!src) return "";
      const alt = (readAttr(attrs, "alt") ?? "").slice(0, 200);
      const width = parseImageDimension(readAttr(attrs, "width"));
      const height = parseImageDimension(readAttr(attrs, "height"));
      // no-referrer: many image hosts refuse requests that carry another site's Referer (hotlink protection).
      return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${width ? ` width="${width}"` : ""}${height ? ` height="${height}"` : ""} referrerpolicy="no-referrer">`;
    }

    return "";
  });
}

function renderBlock(block: string): string {
  const lines = block.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return "";

  // A line that is only an image address is shown as the picture.
  if (lines.length === 1) {
    const src = toImageSrc(lines[0]);
    if (src) return imageHtml(src);
  }

  const heading = isMarkdownHeading(lines[0]) ? stripMarkdownHeading(lines[0]) : null;
  const contentLines = heading ? lines.slice(1) : lines;
  const listItems = contentLines.filter(isMarkdownListItem).map(stripMarkdownListMarker);
  const nonListLines = contentLines.filter((line) => !isMarkdownListItem(line));

  const sections: string[] = [];

  if (heading) {
    sections.push(`<h3>${markdownInlineToHtml(heading)}</h3>`);
  }

  if (listItems.length > 0) {
    sections.push(`<ul>${listItems.map((item) => `<li>${markdownInlineToHtml(item)}</li>`).join("")}</ul>`);
  }

  // Blockquotes: consecutive "&gt; " lines become one <blockquote>.
  //
  // This was previously unsupported — a "&gt; quoted" line fell through to
  // renderParagraph and came out as an escaped literal "&gt;". Now that legacy
  // markdown is migrated to HTML on first read (see src/lib/richText.ts), an
  // unsupported case is no longer just "shown oddly", it's baked permanently
  // into the stored document, so it needs handling here.
  const quoteLines = nonListLines.filter(isMarkdownQuoteLine).map(stripMarkdownQuoteMarker);
  const proseLines = nonListLines.filter((line) => !isMarkdownQuoteLine(line));

  if (proseLines.length > 0) {
    sections.push(renderParagraph(proseLines));
  }

  if (quoteLines.length > 0) {
    sections.push(`<blockquote>${quoteLines.map((line) => markdownInlineToHtml(line)).join("<br />")}</blockquote>`);
  }

  return sections.join("");
}

function renderParagraph(content: string | string[]): string {
  const lines = Array.isArray(content) ? content : [content];
  const cleaned = lines.map((line) => line.trim()).filter(Boolean);
  if (!cleaned.length) return "";
  return `<p>${cleaned.map((line) => markdownInlineToHtml(line)).join("<br />")}</p>`;
}

function isMarkdownHeading(value: string): boolean {
  return /^#{1,6}\s+/.test(value) || /^\*\*[^*]+\*\*$/.test(value) || /^__[^_]+__$/.test(value);
}

function stripMarkdownHeading(value: string): string {
  return value
    .replace(/^#{1,6}\s+/, "")
    .replace(/^\*\*([^*]+)\*\*$/, "$1")
    .replace(/^__([^_]+)__$/, "$1")
    .trim();
}

function isMarkdownListItem(value: string): boolean {
  return /^[-*]\s+/.test(value) || /^\d+\.\s+/.test(value);
}

function isMarkdownQuoteLine(value: string): boolean {
  return /^>\s?/.test(value);
}

function stripMarkdownQuoteMarker(value: string): string {
  return value.replace(/^>\s?/, "").trim();
}

function stripMarkdownListMarker(value: string): string {
  return value.replace(/^[-*]\s+/, "").replace(/^\d+\.\s+/, "").trim();
}

function markdownInlineToHtml(value: string): string {
  const escaped = escapeHtml(value);
  return escaped
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__(.+?)__/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/_(.+?)_/g, "<em>$1</em>");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function imageHtml(src: string): string {
  return `<img src="${escapeHtml(src)}" alt="" referrerpolicy="no-referrer">`;
}

/**
 * Notes saved before the editor learned to turn pasted image addresses into
 * pictures contain `<a href="U">U</a>` where U is an image. Show those as
 * images too. Only anchors whose visible text IS the address are touched, so a
 * deliberate link such as "see the diagram" stays a link.
 */
function imageLinksToImages(html: string): string {
  return html.replace(/<a href="([^"]+)"[^>]*>([^<]*)<\/a>/gi, (whole: string, hrefAttr: string, text: string) => {
    const href = decodeAttr(hrefAttr);
    const label = decodeAttr(text).trim();
    if (!label || (label !== href && label !== href.replace(/^https:\/\//i, ""))) return whole;
    const src = toImageSrc(href);
    return src ? imageHtml(src) : whole;
  });
}
