// The sidebar panel that lists every section with the chosen category across the vault

import {
  ItemView,
  Keymap,
  Menu,
  Notice,
  SearchComponent,
  TFile,
  ViewStateResult,
  WorkspaceLeaf,
  debounce,
} from "obsidian"
import { countSections, matchingSearch, withAllCategories } from "./filter"
import type { TaggedSection } from "./index"
import type SectionCategoriesPlugin from "./main"
import { CategoryPickerModal } from "./picker"
import { categoryNameProblem, countOf, sameName } from "./sections"
import type { Category } from "./settings"

export const PANEL_VIEW = "section-categories-panel"

export class CategoryPanelView extends ItemView {
  private plugin: SectionCategoriesPlugin
  private selected: string | null = null
  // Whether the tags that match no category are showing, instead of the selected category
  private showUnmatched = false
  // The ids of other categories a section must also have to be listed
  private alsoTagged = new Set<string>()
  private search = ""
  // The search box is kept between redraws, as replacing it would interrupt typing
  private layout: { top: HTMLElement; searchRow: HTMLElement; searchBox: SearchComponent; results: HTMLElement } | null =
    null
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

  select(category: Category): void {
    if (this.selected === null || !sameName(this.selected, category.name)) this.alsoTagged.clear()
    this.selected = category.name
    this.plugin.jumper.choose(category.name)
    this.showUnmatched = false
    this.app.workspace.requestSaveLayout()
    this.render()
  }

  clearFilters(): void {
    this.alsoTagged.clear()
    this.search = ""
    this.layout?.searchBox.setValue("")
    this.render()
  }

  // Keeps the same category chosen when it is renamed
  categoryRenamed(oldName: string, newName: string): void {
    if (this.selected === null || !sameName(this.selected, oldName)) return
    this.selected = newName
    this.app.workspace.requestSaveLayout()
  }

  private getLayout() {
    if (this.layout) return this.layout
    const container = this.contentEl
    container.empty()
    container.addClass("sc-panel")
    const top = container.createDiv()
    const searchRow = container.createDiv({ cls: "sc-panel-search" })
    const searchBox = new SearchComponent(searchRow)
      .setPlaceholder("Search headings and notes...")
      .setValue(this.search)
      .onChange((value) => {
        this.search = value
        this.followInJumps()
        this.render()
      })
    const results = container.createDiv()
    this.layout = { top, searchRow, searchBox, results }
    return this.layout
  }

  render(): void {
    const { top, searchRow, results } = this.getLayout()
    top.empty()
    results.empty()
    // Shown again below if there are sections to search
    searchRow.hidden = true

    const { index, settings } = this.plugin
    const categories = settings.categories
    const unmatched = index.ready ? index.unmatchedNames(categories.map((category) => category.name)) : []
    // Goes back to the selected category once every unmatched tag is dealt with
    if (index.ready && unmatched.length === 0) this.showUnmatched = false

    if (categories.length === 0 && unmatched.length === 0) {
      results.createDiv({ cls: "sc-panel-empty", text: "Add a category in the Section Categories settings to get started." })
      return
    }

    // Falls back to the first category if the chosen one was deleted or renamed
    const current = categories.find((category) => this.selected !== null && sameName(category.name, this.selected))
    const selected = current ?? (categories.length > 0 ? categories[0] : null)
    if (selected) this.selected = selected.name
    const showUnmatched = unmatched.length > 0 && (this.showUnmatched || !selected)

    const picker = top.createDiv({ cls: "sc-panel-categories" })
    for (const category of categories) {
      const button = picker.createEl("button", { cls: "sc-panel-category" })
      if (category === selected && !showUnmatched) button.addClass("is-active")
      button.style.setProperty("--sc-colour", category.colour)
      button.createSpan({ cls: "sc-swatch" })
      button.createSpan({ text: category.name })
      if (this.plugin.index.ready) {
        button.createSpan({ cls: "sc-panel-count", text: String(this.plugin.index.count(category.name)) })
      }
      button.addEventListener("click", () => this.select(category))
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
      results.createDiv({ cls: "sc-panel-empty", text: "Reading your notes..." })
      return
    }

    if (showUnmatched || !selected) {
      this.renderUnmatched(results, unmatched)
      return
    }

    const { all, also, tagged, shown, isFiltered } = this.narrowDown(selected)
    if (all.size === 0) {
      results.createDiv({
        cls: "sc-panel-empty",
        text: `No sections are tagged ${selected.name} yet. Put your cursor in a section and run "Tag current section".`,
      })
      return
    }

    searchRow.hidden = false
    this.renderAlsoTagged(results, selected, tagged, also)
    const summary = results.createDiv({ cls: "sc-panel-summary" })
    const total = countOf(countSections(all), "section")
    const matching = shown.size === 0 ? "No sections match" : `${countSections(shown)} of ${total}`
    summary.createSpan({ text: isFiltered ? matching : total })
    const buttons = summary.createDiv({ cls: "sc-panel-summary-buttons" })
    if (isFiltered) {
      const clear = buttons.createEl("button", { text: "Clear" })
      clear.addEventListener("click", () => this.clearFilters())
    }
    if (shown.size > 0) {
      const exportButton = buttons.createEl("button", { text: "Export to note" })
      exportButton.addEventListener("click", () => {
        // Stops a double click from making two notes
        exportButton.disabled = true
        const names = [selected, ...also].map((category) => category.name).join(" and ")
        const search = this.search.trim()
        const description = `tagged ${names}${search ? `, matching "${search}"` : ""}`
        void this.plugin.exportSections(selected.name, description).finally(() => {
          exportButton.disabled = false
        })
      })
    }

    const list = results.createDiv({ cls: "sc-panel-list" })
    list.style.setProperty("--sc-colour", selected.colour)
    this.renderSections(list, selected.name, shown)
  }

  // Applies the filters and search to a category's sections
  private narrowDown(selected: Category) {
    const all = this.plugin.index.sectionsIn(selected.name)
    const also = this.plugin.settings.categories.filter(
      (category) => category !== selected && this.alsoTagged.has(category.id)
    )
    const tagged = withAllCategories(
      all,
      also.map((category) => category.name)
    )
    const shown = matchingSearch(tagged, this.search)
    return { all, also, tagged, shown, isFiltered: also.length > 0 || this.search.trim().length > 0 }
  }

  // The sections listed for a category, or null if the panel is not filtering that category
  filteredSections(name: string): Map<string, TaggedSection[]> | null {
    const selected = this.plugin.categoryFor(name)
    if (!selected || this.showUnmatched || this.selected === null || !sameName(this.selected, name)) return null
    const { shown, isFiltered } = this.narrowDown(selected)
    return isFiltered ? shown : null
  }

  // Makes the next jump use the category being filtered, wherever the cursor is
  private followInJumps(): void {
    if (this.selected !== null) this.plugin.jumper.choose(this.selected)
  }

  // Buttons for narrowing the list to sections that have other categories too
  private renderAlsoTagged(
    container: HTMLElement,
    selected: Category,
    tagged: Map<string, TaggedSection[]>,
    also: Category[]
  ): void {
    // Only offers categories that would leave something to show, and those already on
    const options = this.plugin.settings.categories.filter(
      (category) =>
        category !== selected && (also.includes(category) || withAllCategories(tagged, [category.name]).size > 0)
    )
    if (options.length === 0) return

    const row = container.createDiv({ cls: "sc-panel-also" })
    row.createSpan({ cls: "sc-panel-also-label", text: "Also tagged" })
    for (const category of options) {
      const isOn = also.includes(category)
      const button = row.createEl("button", { cls: "sc-panel-category", text: category.name })
      if (isOn) button.addClass("is-active")
      button.setAttribute("aria-pressed", String(isOn))
      button.style.setProperty("--sc-colour", category.colour)
      button.addEventListener("click", () => {
        if (isOn) this.alsoTagged.delete(category.id)
        else this.alsoTagged.add(category.id)
        this.followInJumps()
        this.render()
      })
    }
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

      this.renderSections(group, name, this.plugin.index.sectionsIn(name))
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
    this.clearFilters()
    // Shown next if this was the last unmatched tag
    this.selected = name
    await this.plugin.addCategory(name)
    new Notice(`Created ${name}. You can change its colour in the Section Categories settings.`)
  }

  // Lists sections tagged with a name, grouped by note
  private renderSections(list: HTMLElement, name: string, groups: Map<string, TaggedSection[]>): void {
    for (const [path, sections] of groups) {
      const file = this.app.vault.getAbstractFileByPath(path)
      if (!(file instanceof TFile)) continue

      const group = list.createDiv({ cls: "sc-panel-file" })
      group.createDiv({ cls: "sc-panel-file-name", text: file.basename })

      for (const section of sections) {
        const item = group.createDiv({ cls: "sc-panel-item" })
        item.createDiv({ cls: "sc-panel-heading", text: section.heading || "Untitled heading" })
        if (this.plugin.settings.showPreviews && section.preview) {
          item.createDiv({ cls: "sc-panel-preview", text: section.preview })
        }
        item.style.setProperty("--sc-indent", String(section.level - 1))
        item.addEventListener("click", (event) => {
          // Ctrl clicking opens it in a new tab
          void this.plugin.jumper.open(section, name, Keymap.isModEvent(event))
        })
        item.addEventListener("contextmenu", (event) => {
          event.preventDefault()
          this.openMenu(section, name, event)
        })
      }
    }
  }

  // The right click menu for a section. The name is the category or unmatched tag it is listed under.
  private openMenu(section: TaggedSection, name: string, event: MouseEvent): void {
    const retag = (updated: string[]): void => {
      void this.plugin.retagSection(section, updated)
    }
    new Menu()
      .addItem((item) =>
        item
          .setTitle(`Remove ${name}`)
          .setIcon("x")
          .onClick(() => retag(section.categories.filter((category) => !sameName(category, name))))
      )
      .addItem((item) =>
        item
          .setTitle("Change category...")
          .setIcon("palette")
          .onClick(() => this.plugin.chooseFromList(section.categories, "replace", retag))
      )
      .addItem((item) =>
        item
          .setTitle("Add extra category...")
          .setIcon("plus")
          .onClick(() => this.plugin.chooseFromList(section.categories, "add", retag))
      )
      .addSeparator()
      .addItem((item) =>
        item
          .setTitle("Open in new tab")
          .setIcon("file-plus")
          .onClick(() => void this.plugin.jumper.open(section, name, "tab"))
      )
      .showAtMouseEvent(event)
  }
}
