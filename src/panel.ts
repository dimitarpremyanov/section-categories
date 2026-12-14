// The sidebar panel that lists every section with the chosen category across the vault

import { ItemView, Keymap, MarkdownView, Notice, TFile, ViewStateResult, WorkspaceLeaf, debounce } from "obsidian"
import type SectionCategoriesPlugin from "./main"
import { CategoryPickerModal } from "./picker"
import { categoryNameProblem, countOf, sameName } from "./sections"

export const PANEL_VIEW = "section-categories-panel"

export class CategoryPanelView extends ItemView {
  private plugin: SectionCategoriesPlugin
  private selected: string | null = null
  // Whether the tags that match no category are showing, instead of the selected category
  private showUnmatched = false
  private stopListening: (() => void) | null = null
  // Waits until edits pause before redrawing, so typing in a note does not redraw the panel on every key
  private scheduleRender = debounce(() => this.render(), 300, true)

  constructor(leaf: WorkspaceLeaf, plugin: SectionCategoriesPlugin) {
    super(leaf)
    this.plugin = plugin
  }

  getViewType(): string {
    return PANEL_VIEW
  }

  getDisplayText(): string {
    return "Section categories"
  }

  getIcon(): string {
    return "palette"
  }

  async onOpen(): Promise<void> {
    this.stopListening = this.plugin.index.onChange(() => this.scheduleRender())
    this.render()
  }

  async onClose(): Promise<void> {
    this.stopListening?.()
  }

  // Remembers the chosen category when Obsidian restarts
  getState(): Record<string, unknown> {
    return { ...super.getState(), category: this.selected, unmatched: this.showUnmatched }
  }

  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const saved = state as { category?: unknown; unmatched?: unknown } | null
    if (saved && typeof saved.category === "string") this.selected = saved.category
    if (saved && typeof saved.unmatched === "boolean") this.showUnmatched = saved.unmatched
    await super.setState(state, result)
    this.render()
  }

  // Keeps the same category chosen when it is renamed
  categoryRenamed(oldName: string, newName: string): void {
    if (this.selected === null || !sameName(this.selected, oldName)) return
    this.selected = newName
    this.app.workspace.requestSaveLayout()
  }

  render(): void {
    const container = this.contentEl
    container.empty()
    container.addClass("sc-panel")

    const { index, settings } = this.plugin
    const categories = settings.categories
    const unmatched = index.ready ? index.unmatchedNames(categories.map((category) => category.name)) : []
    // Goes back to the selected category once every unmatched tag is dealt with
    if (index.ready && unmatched.length === 0) this.showUnmatched = false

    if (categories.length === 0 && unmatched.length === 0) {
      container.createDiv({ cls: "sc-panel-empty", text: "Add a category in the Section Categories settings to get started." })
      return
    }

    // Falls back to the first category if the chosen one was deleted or renamed
    const current = categories.find((category) => this.selected !== null && sameName(category.name, this.selected))
    const selected = current ?? (categories.length > 0 ? categories[0] : null)
    if (selected) this.selected = selected.name
    const showUnmatched = unmatched.length > 0 && (this.showUnmatched || !selected)

    const picker = container.createDiv({ cls: "sc-panel-categories" })
    for (const category of categories) {
      const button = picker.createEl("button", { cls: "sc-panel-category" })
      if (category === selected && !showUnmatched) button.addClass("is-active")
      button.style.setProperty("--sc-colour", category.colour)
      button.createSpan({ cls: "sc-swatch" })
      button.createSpan({ text: category.name })
      if (this.plugin.index.ready) {
        button.createSpan({ cls: "sc-panel-count", text: String(this.plugin.index.count(category.name)) })
      }
      button.addEventListener("click", () => {
        this.selected = category.name
        this.showUnmatched = false
        this.app.workspace.requestSaveLayout()
        this.render()
      })
    }

    if (unmatched.length > 0) {
      const button = picker.createEl("button", { cls: "sc-panel-category sc-unmatched" })
      if (showUnmatched) button.addClass("is-active")
      button.createSpan({ text: "Unmatched tags" })
      button.createSpan({ cls: "sc-panel-count", text: String(unmatched.length) })
      button.addEventListener("click", () => {
        this.showUnmatched = true
        this.app.workspace.requestSaveLayout()
        this.render()
      })
    }

    if (!this.plugin.index.ready) {
      container.createDiv({ cls: "sc-panel-empty", text: "Reading your notes..." })
      return
    }

    if (showUnmatched || !selected) {
      this.renderUnmatched(container, unmatched)
      return
    }

    if (index.count(selected.name) === 0) {
      container.createDiv({
        cls: "sc-panel-empty",
        text: `No sections are tagged ${selected.name} yet. Put your cursor in a section and run "Tag current section".`,
      })
      return
    }

    const list = container.createDiv({ cls: "sc-panel-list" })
    list.style.setProperty("--sc-colour", selected.colour)
    this.renderSections(list, selected.name)
  }

  // Lists each tag that matches no category, with ways to fix it
  private renderUnmatched(container: HTMLElement, names: string[]): void {
    const { categories } = this.plugin.settings
    container.createDiv({
      cls: "sc-panel-empty sc-unmatched-intro",
      text: "These tags match no category, so their sections have no colour from them.",
    })

    for (const name of names) {
      const group = container.createDiv({ cls: "sc-panel-list sc-unmatched" })
      const count = this.plugin.index.count(name)
      const header = group.createDiv({ cls: "sc-unmatched-header" })
      header.createSpan({ cls: "sc-unmatched-name", text: name })
      header.createSpan({ cls: "sc-panel-count", text: countOf(count, "section") })

      const buttons = group.createDiv({ cls: "sc-unmatched-buttons" })
      const createButton = buttons.createEl("button", { text: "Create category" })
      createButton.addEventListener("click", () => void this.createCategory(name))

      if (categories.length > 0) {
        const moveButton = buttons.createEl("button", { text: "Move to..." })
        moveButton.addEventListener("click", () => {
          const placeholder = `Choose a category for the ${countOf(count, "section")} tagged ${name}. This cannot be undone.`
          new CategoryPickerModal(this.app, categories, [], placeholder, (category) => {
            void this.plugin.moveUnmatchedTag(name, category)
          }).open()
        })
      }

      this.renderSections(group, name)
    }
  }

  private async createCategory(name: string): Promise<void> {
    const problem = categoryNameProblem(
      name,
      this.plugin.settings.categories.map((category) => category.name)
    )
    if (problem) {
      new Notice(problem)
      return
    }
    // Shown next if this was the last unmatched tag
    this.selected = name
    await this.plugin.addCategory(name)
    new Notice(`Created ${name}. You can change its colour in the Section Categories settings.`)
  }

  // Lists the sections tagged with a name, grouped by note
  private renderSections(list: HTMLElement, name: string): void {
    for (const [path, sections] of this.plugin.index.sectionsIn(name)) {
      const file = this.app.vault.getAbstractFileByPath(path)
      if (!(file instanceof TFile)) continue

      const group = list.createDiv({ cls: "sc-panel-file" })
      group.createDiv({ cls: "sc-panel-file-name", text: file.basename })

      for (const section of sections) {
        const item = group.createDiv({ cls: "sc-panel-item", text: section.heading || "Untitled heading" })
        item.style.setProperty("--sc-indent", String(section.level - 1))
        item.addEventListener("click", (event) => {
          void this.openSection(file, section.line, event)
        })
      }
    }
  }

  // Opens the note at the section's heading. Ctrl clicking opens it in a new tab.
  private async openSection(file: TFile, line: number, event: MouseEvent): Promise<void> {
    const leaf = this.app.workspace.getLeaf(Keymap.isModEvent(event))
    await leaf.openFile(file, { eState: { line } })

    const view = leaf.view
    if (view instanceof MarkdownView && view.getMode() === "source") {
      const position = { line, ch: 0 }
      view.editor.setCursor(position)
      view.editor.scrollIntoView({ from: position, to: position }, true)
      view.editor.focus()
    }
  }
}
