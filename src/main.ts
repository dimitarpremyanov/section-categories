import { Editor, MarkdownView, Notice, Plugin } from "obsidian"
import type { EditorView } from "@codemirror/view"
import { refreshEffect, sectionColourExtension } from "./editor"
import { CategoryPickerModal } from "./picker"
import { Section, findSections, formatMarker, sameName, sectionAtLine } from "./sections"
import { DEFAULT_SETTINGS, SectionCategoriesSettingTab, SectionCategoriesSettings } from "./settings"

export default class SectionCategoriesPlugin extends Plugin {
  settings: SectionCategoriesSettings = structuredClone(DEFAULT_SETTINGS)

  async onload(): Promise<void> {
    await this.loadSettings()
    this.addSettingTab(new SectionCategoriesSettingTab(this.app, this))
    this.registerEditorExtension(sectionColourExtension((name) => this.colourFor(name)))

    this.addCommand({
      id: "tag-section",
      name: "Tag current section",
      editorCallback: (editor) => this.pickCategory(editor, "replace"),
    })

    this.addCommand({
      id: "add-extra-category",
      name: "Add extra category to current section",
      editorCallback: (editor) => this.pickCategory(editor, "add"),
    })

    this.addCommand({
      id: "clear-section",
      name: "Remove categories from current section",
      editorCallback: (editor) => {
        const section = this.currentSection(editor)
        if (!section || section.categories.length === 0) {
          new Notice("This section has no categories")
          return
        }
        this.writeCategories(editor, section, [])
      },
    })

    // Adds the option to the right click menu in the editor
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor) => {
        menu.addItem((item) =>
          item
            .setTitle("Tag section with category")
            .setIcon("palette")
            .onClick(() => this.pickCategory(editor, "replace"))
        )
      })
    )
  }

  colourFor(name: string): string | null {
    const category = this.settings.categories.find((item) => sameName(item.name, name))
    return category ? category.colour : null
  }

  currentSection(editor: Editor): Section | null {
    const sections = findSections(editor.getValue().split("\n"))
    return sectionAtLine(sections, editor.getCursor().line)
  }

  // "replace" swaps the section's category for the chosen one.
  // "add" keeps the existing categories and adds the chosen one.
  // In both modes, choosing a category the section already has removes it.
  pickCategory(editor: Editor, mode: "replace" | "add"): void {
    const section = this.currentSection(editor)
    if (!section) {
      new Notice("Put your cursor in a section under a heading first")
      return
    }
    if (this.settings.categories.length === 0) {
      new Notice("Add a category in the Section Categories settings first")
      return
    }
    const placeholder =
      mode === "replace"
        ? "Choose a category. Choosing the ticked one removes it."
        : "Choose a category to add. Choosing a ticked one removes it."

    new CategoryPickerModal(this.app, this.settings.categories, section.categories, placeholder, (category) => {
      const hasIt = section.categories.some((name) => sameName(name, category.name))
      let updated: string[]
      if (hasIt) {
        updated = section.categories.filter((name) => !sameName(name, category.name))
      } else if (mode === "replace") {
        updated = [category.name]
      } else {
        updated = [...section.categories, category.name]
      }
      this.writeCategories(editor, section, updated)
    }).open()
  }

  // Writes, updates or removes the marker line under the section's heading
  writeCategories(editor: Editor, section: Section, categories: string[]): void {
    const heading = section.headingLine
    const headingEnd = { line: heading, ch: editor.getLine(heading).length }

    if (section.markerLine === null) {
      if (categories.length > 0) editor.replaceRange("\n" + formatMarker(categories), headingEnd)
      return
    }

    const marker = section.markerLine
    const markerEnd = { line: marker, ch: editor.getLine(marker).length }
    if (categories.length > 0) {
      editor.replaceRange(formatMarker(categories), { line: marker, ch: 0 }, markerEnd)
    } else {
      // Removes the line break after the heading as well as the marker
      editor.replaceRange("", headingEnd, markerEnd)
    }
  }

  // Tells every open editor to redraw its colours
  refreshEditors(): void {
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (!(leaf.view instanceof MarkdownView)) return
      const view = (leaf.view.editor as unknown as { cm?: EditorView }).cm
      view?.dispatch({ effects: refreshEffect.of(null) })
    })
  }

  async loadSettings(): Promise<void> {
    const saved = await this.loadData()
    this.settings = Object.assign(structuredClone(DEFAULT_SETTINGS), saved)
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings)
    this.refreshEditors()
  }
}
