// The sidebar panel that lists every section with the chosen category across the vault

import { ItemView, Keymap, MarkdownView, TFile, ViewStateResult, WorkspaceLeaf, debounce } from "obsidian"
import type SectionCategoriesPlugin from "./main"
import { sameName } from "./sections"

export const PANEL_VIEW = "section-categories-panel"

export class CategoryPanelView extends ItemView {
  private plugin: SectionCategoriesPlugin
  private selected: string | null = null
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
    return { ...super.getState(), category: this.selected }
  }

  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const saved = state as { category?: unknown } | null
    if (saved && typeof saved.category === "string") this.selected = saved.category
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

    const categories = this.plugin.settings.categories
    if (categories.length === 0) {
      container.createDiv({ cls: "sc-panel-empty", text: "Add a category in the Section Categories settings to get started." })
      return
    }

    // Falls back to the first category if the chosen one was deleted or renamed
    const current = categories.find((category) => this.selected !== null && sameName(category.name, this.selected))
    const selected = current ?? categories[0]
    this.selected = selected.name

    const picker = container.createDiv({ cls: "sc-panel-categories" })
    for (const category of categories) {
      const button = picker.createEl("button", { cls: "sc-panel-category" })
      if (category === selected) button.addClass("is-active")
      button.style.setProperty("--sc-colour", category.colour)
      button.createSpan({ cls: "sc-swatch" })
      button.createSpan({ text: category.name })
      if (this.plugin.index.ready) {
        button.createSpan({ cls: "sc-panel-count", text: String(this.plugin.index.count(category.name)) })
      }
      button.addEventListener("click", () => {
        this.selected = category.name
        this.app.workspace.requestSaveLayout()
        this.render()
      })
    }

    if (!this.plugin.index.ready) {
      container.createDiv({ cls: "sc-panel-empty", text: "Reading your notes..." })
      return
    }

    const groups = this.plugin.index.sectionsIn(selected.name)
    if (groups.size === 0) {
      container.createDiv({
        cls: "sc-panel-empty",
        text: `No sections are tagged ${selected.name} yet. Put your cursor in a section and run "Tag current section".`,
      })
      return
    }

    const list = container.createDiv({ cls: "sc-panel-list" })
    list.style.setProperty("--sc-colour", selected.colour)

    for (const [path, sections] of groups) {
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
