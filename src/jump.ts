// Opens tagged sections, and moves to the next or previous section in a category across the vault

import { MarkdownView, Notice, PaneType, TFile } from "obsidian"
import type { TaggedSection } from "./index"
import type SectionCategoriesPlugin from "./main"
import { findSections, sameName, sectionAtLine } from "./sections"

interface Place {
  path: string
  line: number
  // The categories of the section around the cursor
  categories: string[]
  // Whether this is still the section that was last opened
  isLastOpened: boolean
}

// Returns the position in the list to move to, going round to the other end if needed.
// The sections must be sorted by note path and then by line, as the index returns them.
export function findJump(sections: TaggedSection[], from: { path: string; line: number } | null, step: 1 | -1): number {
  const end = step === 1 ? 0 : sections.length - 1
  if (!from) return end
  const compare = (section: TaggedSection): number => section.path.localeCompare(from.path) || section.line - from.line

  if (step === 1) {
    const next = sections.findIndex((section) => compare(section) > 0)
    return next === -1 ? end : next
  }
  for (let position = sections.length - 1; position >= 0; position--) {
    if (compare(sections[position]) < 0) return position
  }
  return end
}

export class SectionJumper {
  // The category being followed. Decides which one to use in a section with several.
  private category: string | null = null
  // Set when a category is chosen in the panel, so the next jump uses it wherever the cursor is
  private justChosen = false
  // Where the last opened section is, as reading view has no cursor
  private lastOpened: { path: string; line: number } | null = null
  private notice: Notice | null = null
  private jumping = false

  constructor(private plugin: SectionCategoriesPlugin) {}

  choose(category: string): void {
    this.category = category
    this.justChosen = true
  }

  categoryRenamed(oldName: string, newName: string): void {
    if (this.category !== null && sameName(this.category, oldName)) this.category = newName
  }

  // Opens the note at the section's heading
  async open(section: TaggedSection, category: string, pane: PaneType | boolean): Promise<void> {
    const { vault, workspace } = this.plugin.app
    const file = vault.getAbstractFileByPath(section.path)
    if (!(file instanceof TFile)) return
    this.category = category
    this.justChosen = false

    const { line } = section
    const leaf = workspace.getLeaf(pane)
    await leaf.openFile(file, { eState: { line } })
    this.lastOpened = { path: section.path, line }

    const view = leaf.view
    if (view instanceof MarkdownView && view.getMode() === "source") {
      const position = { line, ch: 0 }
      view.editor.setCursor(position)
      view.editor.scrollIntoView({ from: position, to: position }, true)
      view.editor.focus()
    }
  }

  async jump(step: 1 | -1): Promise<void> {
    // Ignores extra presses while a note is still opening
    if (this.jumping) return
    this.jumping = true
    try {
      await this.jumpOnce(step)
    } finally {
      this.jumping = false
    }
  }

  private async jumpOnce(step: 1 | -1): Promise<void> {
    const { index } = this.plugin
    if (!index.ready) {
      this.show("Your notes are still being read. Try again in a moment.")
      return
    }

    const place = this.currentPlace()
    const category = this.categoryToFollow(place)
    if (category === null) {
      this.show("Put your cursor in a tagged section first, or choose a category in the category panel")
      return
    }
    // Goes through only what the panel lists, if it is filtering this category
    const filtered = this.plugin.filteredSections(category)
    const sections = Array.from((filtered ?? index.sectionsIn(category)).values()).flat()
    if (sections.length === 0) {
      this.show(
        filtered
          ? `No ${category} sections match the search and filters in the category panel`
          : `No sections are tagged ${category}`
      )
      return
    }

    const position = findJump(sections, place, step)
    await this.open(sections[position], category, false)
    this.show(`${category}${filtered ? " (filtered)" : ""}: ${position + 1} of ${sections.length}`, 2000)
  }

  private currentPlace(): Place | null {
    const { workspace } = this.plugin.app
    // The most recent note is used when the panel or another sidebar has the focus
    const view = workspace.getActiveViewOfType(MarkdownView) ?? workspace.getMostRecentLeaf()?.view
    if (!(view instanceof MarkdownView) || !view.file) return null
    const { path } = view.file

    // Includes edits that are not saved yet, so the line numbers are right
    const text = view.getViewData()
    this.plugin.index.update(path, text)

    let line = -1
    if (view.getMode() === "source") line = view.editor.getCursor().line
    else if (this.lastOpened?.path === path) line = this.lastOpened.line

    // The innermost tagged section around the line, which is the one that colours it
    let categories: string[] = []
    const sections = findSections(text.split(/\r?\n/))
    for (const section of sections) {
      const inside = section.headingLine <= line && line <= section.endLine
      if (inside && section.categories.length > 0) categories = section.categories
    }
    const isLastOpened =
      this.lastOpened?.path === path && sectionAtLine(sections, line)?.headingLine === this.lastOpened.line
    return { path, line, categories, isLastOpened }
  }

  private categoryToFollow(place: Place | null): string | null {
    const { category } = this
    if (category !== null && this.justChosen) return category
    // Keeps going after the category is removed from the section just visited,
    // such as clearing "To revise" from each section once it is done
    if (category !== null && place?.isLastOpened) return category

    const here = place?.categories ?? []
    if (here.length > 0) {
      const following = category !== null && here.some((name) => sameName(name, category))
      return following ? category : here[0]
    }
    // Outside any tagged section, carries on with the last category if it is still in use
    return category !== null && this.plugin.index.count(category) > 0 ? category : null
  }

  // Replaces the last message, so quick jumps do not pile up messages
  private show(message: string, duration?: number): void {
    this.notice?.hide()
    this.notice = new Notice(message, duration)
  }
}
