// Colours tagged sections in reading view, and labels their headings.
// Obsidian renders a note in reading view as a list of blocks (a heading, a paragraph, a list and so on),
// and calls this for each block as it is drawn.

import { MarkdownPostProcessorContext } from "obsidian"
import { FindCategory, OpenCategory, createLabels, matchCategories } from "./labels"
import { categoryForEachLine, findSections } from "./sections"

interface NoteLines {
  text: string
  categories: (string | null)[]
  // The names in each section's marker, by heading line
  headings: Map<number, string[]>
}

export function createReadingProcessor(
  find: FindCategory,
  open: OpenCategory,
  // An extra class for the strength of the bands, if they are not the normal strength
  bandClass: () => string | null = () => null
) {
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
        headings: new Map(sections.map((section) => [section.headingLine, section.categories])),
      }
      // Keeps memory use small in large vaults
      if (cache.size > 50) cache.clear()
      cache.set(ctx.sourcePath, note)
    }

    const names = note.headings.get(info.lineStart)
    const labelled = matchCategories(names ?? [], find)
    if (labelled.length > 0) {
      el.querySelector("h1, h2, h3, h4, h5, h6")?.appendChild(createLabels(el.ownerDocument, labelled, open))
    }

    const name = note.categories[info.lineStart]
    const category = name ? find(name) : null
    if (!category) return

    el.addClass("sc-reading-section")
    if (names) el.addClass("sc-reading-heading")
    const strength = bandClass()
    if (strength) el.addClass(strength)
    el.style.setProperty("--sc-colour", category.colour)
  }
}
