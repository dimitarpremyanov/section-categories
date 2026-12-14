// Makes the short plain text previews shown under each heading in the panel

// Enough to fill two lines of a wide sidebar
const MAX_LENGTH = 200
// Long sections are not read to the end, as only the start is shown
const MAX_LINES = 40
// Very long lines, such as pasted data, would be slow to tidy up
const MAX_LINE_LENGTH = 1000

// Takes the lines below a heading, up to the next heading
export function previewText(lines: string[]): string {
  const text = lines
    .slice(0, MAX_LINES)
    .join("\n")
    // Comments, including category markers. One that is cut off runs to the end.
    .replace(/%%[\s\S]*?(%%|$)/g, "")
    .replace(/<!--[\s\S]*?(-->|$)/g, "")
    .split("\n")
    .map((line) => plainLine(line.slice(0, MAX_LINE_LENGTH)))
    .filter((line) => line.length > 0)
    .join(" ")

  if (text.length <= MAX_LENGTH) return text
  const cut = text.slice(0, MAX_LENGTH)
  const lastSpace = cut.lastIndexOf(" ")
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut) + "…"
}

// Removes the Markdown symbols from a line, leaving what would be read
function plainLine(line: string): string {
  // Code fences, horizontal rules and the line under a table's header have nothing to read
  if (/^\s*(`{3,}|~{3,})/.test(line) || /^[\s|:*_-]+$/.test(line)) return ""
  return (
    line
      // Quotes, callouts, then bullets, numbers and checkboxes
      .replace(/^[\s>]+/, "")
      .replace(/^\[![^\]]*\][+-]?\s*/, "")
      .replace(/^([-*+]|\d+[.)])\s+(\[.\]\s+)?/, "")
      // Images and embeds, then footnotes and block ids. An address may be cut off in a long line.
      .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*(\)|$)/g, "")
      .replace(/\[\^[^\]]*\]|\s\^[\w-]+\s*$/g, "")
      // Links keep the text that is shown for them
      .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
      .replace(/\[([^\]]*)\]\([^)]*(?:\)|$)/g, "$1")
      .replace(/<\/?[a-z][^>]*>/gi, "")
      // Highlights, strikethrough and code, then bold before italic as one can be inside the other
      .replace(/(==|~~|`+)(\S|\S.*?\S)\1/g, "$2")
      .replace(/\*\*(\S|\S.*?\S)\*\*/g, "$1")
      .replace(/\*(\S|\S.*?\S)\*/g, "$1")
      .replace(/(^|[^\p{L}\p{N}_])__(\S|\S.*?\S)__(?![\p{L}\p{N}_])/gu, "$1$2")
      .replace(/(^|[^\p{L}\p{N}_])_(\S|\S.*?\S)_(?![\p{L}\p{N}_])/gu, "$1$2")
      // Table cells
      .replace(/\s*\|\s*/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  )
}
