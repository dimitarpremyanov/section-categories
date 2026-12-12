// Colours tagged sections in reading view.
// Obsidian renders a note in reading view as a list of blocks (a heading, a paragraph, a list and so on),
// and calls this for each block as it is drawn.

import { MarkdownPostProcessorContext } from "obsidian"
import { categoryForEachLine, findSections } from "./sections"

interface NoteLines {
  text: string
  categories: (string | null)[]
  headingLines: Set<number>
}

export function createReadingProcessor(colourFor: (name: string) => string | null) {
  // Every block in a note gets the same full text, so the sections are worked out
  // once per note and reused for the rest of its blocks
  const cache = new Map<string, NoteLines>()

  return (el: HTMLElement, ctx: MarkdownPostProcessorContext): void => {
    const info = ctx.getSectionInfo(el)
    if (!info) return

    let note = cache.get(ctx.sourcePath)
    if (!note || note.text !== info.text) {
      const lines = info.text.split(/\r?\n/)
      const sections = findSections(lines)
      note = {
        text: info.text,
        categories: categoryForEachLine(sections, lines.length),
        headingLines: new Set(sections.map((section) => section.headingLine)),
      }
      // Keeps memory use small in large vaults
      if (cache.size > 50) cache.clear()
      cache.set(ctx.sourcePath, note)
    }

    const category = note.categories[info.lineStart]
    const colour = category ? colourFor(category) : null
    if (!colour) return

    el.addClass("sc-reading-section")
    if (note.headingLines.has(info.lineStart)) el.addClass("sc-reading-heading")
    el.style.setProperty("--sc-colour", colour)
  }
}
