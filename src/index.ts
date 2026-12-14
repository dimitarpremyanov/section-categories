// Keeps a list of every tagged section in the vault, so the panel can show them without
// reading every note again each time it draws

import { App } from "obsidian"
import { previewText } from "./preview"
import { findSections, sameName } from "./sections"

export interface TaggedSection {
  path: string
  heading: string
  line: number
  level: number
  categories: string[]
  // The start of the section's text, or empty if it has none
  preview: string
}

// The # marks at the start of a heading, and any closing # marks at the end
const HEADING_MARKS = /^#{1,6}\s+|\s+#+\s*$/g

export class CategoryIndex {
  private byFile = new Map<string, TaggedSection[]>()
  private listeners = new Set<() => void>()
  ready = false

  // Returns a function that stops listening
  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async build(app: App): Promise<void> {
    for (const file of app.vault.getMarkdownFiles()) {
      const text = await app.vault.cachedRead(file)
      this.store(file.path, text)
    }
    this.ready = true
    this.notify()
  }

  update(path: string, text: string): void {
    this.store(path, text)
    this.notify()
  }

  remove(path: string): void {
    if (this.byFile.delete(path)) this.notify()
  }

  rename(oldPath: string, newPath: string): void {
    const sections = this.byFile.get(oldPath)
    if (!sections) return
    this.byFile.delete(oldPath)
    this.byFile.set(
      newPath,
      sections.map((section) => ({ ...section, path: newPath }))
    )
    this.notify()
  }

  // Tagged sections for one category, grouped by note and sorted by note path
  sectionsIn(category: string): Map<string, TaggedSection[]> {
    const groups = new Map<string, TaggedSection[]>()
    const paths = Array.from(this.byFile.keys()).sort((a, b) => a.localeCompare(b))
    for (const path of paths) {
      const matching = (this.byFile.get(path) ?? []).filter((section) =>
        section.categories.some((name) => sameName(name, category))
      )
      if (matching.length > 0) groups.set(path, matching)
    }
    return groups
  }

  // Every category used in a note. The same name can appear more than once.
  categoriesIn(path: string): string[] {
    return (this.byFile.get(path) ?? []).flatMap((section) => section.categories)
  }

  // Names used in notes that match none of the given categories, such as typos or tags left
  // behind by a deleted category. Spelled the way they are first found.
  unmatchedNames(categories: string[]): string[] {
    const known = new Set(categories.map((name) => name.trim().toLowerCase()))
    const found = new Map<string, string>()
    for (const sections of this.byFile.values()) {
      for (const name of sections.flatMap((section) => section.categories)) {
        const key = name.trim().toLowerCase()
        if (!known.has(key) && !found.has(key)) found.set(key, name)
      }
    }
    return Array.from(found.values()).sort((a, b) => a.localeCompare(b))
  }

  count(category: string): number {
    let total = 0
    for (const sections of this.byFile.values()) {
      total += sections.filter((section) => section.categories.some((name) => sameName(name, category))).length
    }
    return total
  }

  private store(path: string, text: string): void {
    // Skips the full scan for notes that cannot contain a marker
    if (!text.includes("%%")) {
      this.byFile.delete(path)
      return
    }
    const lines = text.split(/\r?\n/)
    const tagged = findSections(lines).flatMap((section, position, all) => {
      if (section.categories.length === 0) return []
      const nextHeading = position + 1 < all.length ? all[position + 1].headingLine : lines.length
      return {
        path,
        heading: lines[section.headingLine].replace(HEADING_MARKS, "").trim(),
        line: section.headingLine,
        level: section.level,
        categories: section.categories,
        preview: previewText(lines.slice(section.headingLine + 1, nextHeading)),
      }
    })
    if (tagged.length > 0) {
      this.byFile.set(path, tagged)
    } else {
      this.byFile.delete(path)
    }
  }

  private notify(): void {
    for (const listener of this.listeners) listener()
  }
}
