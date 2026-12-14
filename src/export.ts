// Builds one note out of all the sections in a category, with links back to the originals

import { Section, findSections } from "./sections"

export interface ExportSource {
  title: string
  path: string
  text: string
  // The heading lines of the sections to include, in order
  headingLines: number[]
  // Makes a link to a heading in the original note
  linkTo: (headingLine: number) => string
}

// Each original note gets a level 2 heading, with its sections under it
const SECTION_LEVEL = 3

// Returns the note's text and how many sections it lists. A section inside another one that is
// already included is not repeated, but still counts.
export function buildExport(intro: string, sources: ExportSource[]): { text: string; count: number } {
  const parts = [intro]
  let count = 0
  for (const source of sources) {
    const lines = source.text.split(/\r?\n/)
    const all = findSections(lines)
    let includedTo = -1
    let isFirst = true

    for (const headingLine of source.headingLines) {
      const section = all.find((item) => item.headingLine === headingLine)
      if (!section) continue
      count++
      if (headingLine <= includedTo) continue
      includedTo = section.endLine

      if (isFirst) parts.push(`## ${source.title}`)
      isFirst = false
      const [heading, ...body] = exportSection(lines, all, section, source.path)
      parts.push(heading, source.linkTo(headingLine))
      const text = trimEmptyLines(body).join("\n")
      if (text) parts.push(text)
    }
  }
  return { text: parts.join("\n\n") + "\n", count }
}

function exportSection(lines: string[], all: Section[], section: Section, path: string): string[] {
  const headings = new Map(all.map((item) => [item.headingLine, item]))
  // Markers are left out, or every exported section would be listed twice in the panel
  const markers = new Set(all.map((item) => item.markerLine))
  const result: string[] = []
  for (let index = section.headingLine; index <= section.endLine; index++) {
    if (markers.has(index)) continue
    const heading = headings.get(index)
    const line = linkToOriginal(lines[index], path)
    if (!heading) {
      result.push(line)
      continue
    }
    // Keeps subheadings below their section. Markdown only has six levels.
    const level = Math.min(6, heading.level - section.level + SECTION_LEVEL)
    result.push("#".repeat(level) + line.slice(heading.level))
  }
  return result
}

// Links to a heading or block in the same note would otherwise look for it in the exported note
function linkToOriginal(line: string, path: string): string {
  const note = path.replace(/\.md$/i, "")
  return line
    .replace(/(!?)\[\[#([^\]|]+)(\|[^\]]*)?\]\]/g, (_, embed: string, target: string, alias?: string) => {
      // Embeds have no text of their own, so they need no alias
      const shown = alias ?? (embed ? "" : `|${target}`)
      return `${embed}[[${note}#${target}${shown}]]`
    })
    .replace(/\]\(#([^)\s]+)\)/g, (_, target: string) => `](${encodeURI(path)}#${target})`)
}

function trimEmptyLines(lines: string[]): string[] {
  let start = 0
  let end = lines.length
  while (start < end && lines[start].trim() === "") start++
  while (end > start && lines[end - 1].trim() === "") end--
  return lines.slice(start, end)
}

// Makes a name that is allowed for a note on every system, and in links
export function safeFileName(name: string): string {
  const safe = name
    .replace(/[\\/:*?"<>|#^[\]]+/g, "-")
    .replace(/^[.\s]+|[.\s]+$/g, "")
  return safe || "Category"
}
