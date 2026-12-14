import { Editor, MarkdownView, Notice, Plugin, TFile, normalizePath, stripHeadingForLink } from "obsidian"
import type { EditorView } from "@codemirror/view"
import { nextColour } from "./colours"
import type { TagAction } from "./delete-modal"
import { refreshEffect, sectionColourExtension } from "./editor"
import { ExplorerDots } from "./explorer"
import { ExportSource, buildExport, safeFileName } from "./export"
import { hideMarkersExtension } from "./hide-markers"
import { SectionJumper } from "./jump"
import { markerKeysExtension } from "./marker-keys"
import { CategoryIndex, TaggedSection } from "./index"
import { CategoryPanelView, PANEL_VIEW } from "./panel"
import { CategoryPickerModal } from "./picker"
import { createReadingProcessor } from "./reading"
import {
  Section,
  chooseCategory,
  countOf,
  findSections,
  formatMarker,
  newCategoryId,
  replaceCategoryInText,
  sameName,
  sectionAtLine,
  sectionSignature,
  setCategoriesInText,
} from "./sections"
import { Category, DEFAULT_SETTINGS, SectionCategoriesSettingTab, SectionCategoriesSettings } from "./settings"
import { CategorySuggest } from "./suggest"

// The date where the user is, such as 2026-01-31
function today(): string {
  const now = new Date()
  const pad = (value: number): string => String(value).padStart(2, "0")
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export default class SectionCategoriesPlugin extends Plugin {
  settings: SectionCategoriesSettings = structuredClone(DEFAULT_SETTINGS)
  index = new CategoryIndex()
  jumper = new SectionJumper(this)
  private explorerDots: ExplorerDots | null = null

  // The name each category's commands were last registered under, by category id
  private commandNames = new Map<string, string>()

  // The last known section summary of each note, used to spot when reading view needs redrawing
  private signatures = new Map<string, string>()

  async onload(): Promise<void> {
    await this.loadSettings()
    this.addSettingTab(new SectionCategoriesSettingTab(this.app, this))
    // The medium strength is the normal style, so it needs no class
    const bandClass = (): string | null => {
      const { bandStrength } = this.settings
      return bandStrength === "medium" ? null : `sc-band-${bandStrength}`
    }
    this.registerEditorExtension(sectionColourExtension((name) => this.colourFor(name), bandClass))
    const find = (name: string): Category | null => this.categoryFor(name)
    const open = (category: Category): void => {
      void this.showCategory(category)
    }
    this.registerEditorExtension(hideMarkersExtension(find, open))
    this.registerEditorExtension(markerKeysExtension())
    this.registerMarkdownPostProcessor(createReadingProcessor(find, open, bandClass))

    // Reading view only redraws the blocks that changed, but tagging a heading changes the colour
    // of every block below it. So when a note's sections change, redraw its reading view fully.
    this.registerEvent(
      this.app.metadataCache.on("changed", (file, data) => {
        this.index.update(file.path, data)
        const signature = sectionSignature(data)
        if (this.signatures.get(file.path) === signature) return
        this.signatures.set(file.path, signature)
        this.rerenderReadingViews(file.path)
      })
    )

    // The category panel
    this.registerView(PANEL_VIEW, (leaf) => new CategoryPanelView(leaf, this))
    this.addRibbonIcon("palette", "Open category panel", () => {
      void this.openPanel()
    })
    this.addCommand({
      id: "open-panel",
      name: "Open category panel",
      callback: () => {
        void this.openPanel()
      },
    })

    // The dots in the file explorer. A layout change can mean the file explorer was just opened.
    const explorerDots = new ExplorerDots(this.app, this.index, () =>
      this.settings.showExplorerDots ? this.settings.categories : []
    )
    this.explorerDots = explorerDots
    this.register(() => explorerDots.destroy())
    this.registerEvent(this.app.workspace.on("layout-change", () => explorerDots.scheduleRefresh()))

    // Keeps the index in step with notes being deleted or renamed
    this.registerEvent(this.app.vault.on("delete", (file) => this.index.remove(file.path)))
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => this.index.rename(oldPath, file.path)))

    // Reads every note once Obsidian has finished starting up, so start up is not slowed down
    this.app.workspace.onLayoutReady(() => {
      void this.index.build(this.app)
    })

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

    this.syncCategoryCommands()
    this.registerEditorSuggest(new CategorySuggest(this.app, () => this.settings.categories))

    this.addCommand({
      id: "next-section",
      name: "Go to next section in this category",
      callback: () => {
        void this.jumper.jump(1)
      },
    })

    this.addCommand({
      id: "previous-section",
      name: "Go to previous section in this category",
      callback: () => {
        void this.jumper.jump(-1)
      },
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

  categoryFor(name: string): Category | null {
    return this.settings.categories.find((item) => sameName(item.name, name)) ?? null
  }

  colourFor(name: string): string | null {
    return this.categoryFor(name)?.colour ?? null
  }

  currentSection(editor: Editor): Section | null {
    const sections = findSections(editor.getValue().split("\n"))
    return sectionAtLine(sections, editor.getCursor().line)
  }

  // Gives every category its own commands, so each one can have a hotkey
  private syncCategoryCommands(): void {
    const { categories } = this.settings
    for (const { id, name } of categories) {
      if (this.commandNames.get(id) === name) continue
      this.commandNames.set(id, name)
      // Registering an id again replaces the old command, which updates its name and keeps its hotkey
      this.addCategoryCommand(id, `tag-section-${id}`, `Tag current section: ${name}`, "replace")
      this.addCategoryCommand(id, `add-extra-category-${id}`, `Add extra category to current section: ${name}`, "add")
    }

    for (const id of Array.from(this.commandNames.keys())) {
      if (categories.some((category) => category.id === id)) continue
      this.commandNames.delete(id)
      // Added in Obsidian 1.7.2. In older versions the commands hide themselves until the next restart.
      if (typeof this.removeCommand !== "function") continue
      this.removeCommand(`tag-section-${id}`)
      this.removeCommand(`add-extra-category-${id}`)
    }
  }

  private addCategoryCommand(categoryId: string, commandId: string, name: string, mode: "replace" | "add"): void {
    this.addCommand({
      id: commandId,
      name,
      editorCheckCallback: (checking, editor) => {
        const category = this.settings.categories.find((item) => item.id === categoryId)
        if (!category) return false
        if (checking) return true
        const section = this.currentSection(editor)
        if (!section) {
          new Notice("Put your cursor in a section under a heading first")
          return true
        }
        this.writeCategories(editor, section, chooseCategory(section.categories, category.name, mode))
        return true
      },
    })
  }

  // Lets the user choose a category from a list. See chooseCategory for what each mode does.
  pickCategory(editor: Editor, mode: "replace" | "add"): void {
    const section = this.currentSection(editor)
    if (!section) {
      new Notice("Put your cursor in a section under a heading first")
      return
    }
    this.chooseFromList(section.categories, mode, (updated) => this.writeCategories(editor, section, updated))
  }

  // Shows the list of categories, then passes on what the section's categories should become
  chooseFromList(current: string[], mode: "replace" | "add", onChoose: (updated: string[]) => void): void {
    if (this.settings.categories.length === 0) {
      new Notice("Add a category in the Section Categories settings first")
      return
    }
    const placeholder =
      mode === "replace"
        ? "Choose a category. Choosing the ticked one removes it."
        : "Choose a category to add. Choosing a ticked one removes it."

    new CategoryPickerModal(this.app, this.settings.categories, current, placeholder, (category) => {
      onChoose(chooseCategory(current, category.name, mode))
    }).open()
  }

  // Changes the categories of a section listed in the panel, whose note may not be open.
  // The message shown afterwards has an undo button, as Ctrl+Z only works in an open note.
  async retagSection(section: TaggedSection, categories: string[]): Promise<void> {
    const changed = await this.writeToNote(section, categories)
    if (!changed) return

    const message = document.createDocumentFragment()
    const tags = categories.length > 0 ? `is now tagged ${categories.join(", ")}` : "no longer has any categories"
    const text = document.createElement("span")
    text.textContent = `${section.heading} ${tags}. `
    const undo = document.createElement("button")
    undo.textContent = "Undo"
    message.append(text, undo)
    const notice = new Notice(message, 8000)
    undo.addEventListener("click", () => {
      notice.hide()
      void this.writeToNote(changed, section.categories)
    })
  }

  // Returns the section as it is afterwards, or null if it could not be changed
  private async writeToNote(section: TaggedSection, categories: string[]): Promise<TaggedSection | null> {
    const { vault } = this.app
    const file = vault.getAbstractFileByPath(section.path)
    let line: number | null = null
    try {
      if (file instanceof TFile) {
        await this.saveOpenNotes()
        // Checks first, so a note is not written to when its section cannot be found
        if (setCategoriesInText(await vault.read(file), section, categories)) {
          const text = await vault.process(file, (current) => {
            const result = setCategoriesInText(current, section, categories)
            line = result ? result.line : null
            return result ? result.text : current
          })
          // Updates the panel without waiting for Obsidian to notice the change
          this.index.update(file.path, text)
        }
      }
    } catch (error) {
      console.error(`Section Categories: could not update ${section.path}`, error)
      line = null
    }
    if (line === null) {
      new Notice(`${section.heading} could not be changed. Its note may have just been edited, so try again in a moment.`)
      return null
    }
    return { ...section, line, categories }
  }

  // Copies the sections the panel lists for a category into a new note, and opens it.
  // The description says which sections they are, such as "tagged Criminal and To revise".
  async exportSections(name: string, description: string): Promise<void> {
    const { fileManager, vault, workspace } = this.app
    const listed = (): Map<string, TaggedSection[]> => this.filteredSections(name) ?? this.index.sectionsIn(name)
    try {
      await this.saveOpenNotes()
      const texts = new Map<string, string>()
      for (const path of listed().keys()) {
        const file = vault.getAbstractFileByPath(path)
        if (!(file instanceof TFile)) continue
        const text = await vault.cachedRead(file)
        texts.set(path, text)
        this.index.update(path, text)
      }

      const path = await this.newNotePath(`${safeFileName(name)} sections`)
      const sources: ExportSource[] = []
      // Listed again, as the line numbers may have changed when the notes were read
      for (const [sourcePath, sections] of listed()) {
        const file = vault.getAbstractFileByPath(sourcePath)
        const text = texts.get(sourcePath)
        if (!(file instanceof TFile) || text === undefined) continue
        sources.push({
          title: file.basename,
          path: sourcePath,
          text,
          headingLines: sections.map((section) => section.line),
          linkTo: (line) => {
            const heading = sections.find((section) => section.line === line)?.heading ?? ""
            return fileManager.generateMarkdownLink(file, path, `#${stripHeadingForLink(heading)}`, "Open original")
          },
        })
      }

      const total = countOf(
        sources.reduce((sum, source) => sum + source.headingLines.length, 0),
        "section"
      )
      const intro = `${total} ${description}, exported on ${today()}. This is a copy, so changes here do not affect the original notes.`
      const note = await vault.create(path, buildExport(intro, sources).text)
      await workspace.getLeaf("tab").openFile(note)
      new Notice(`Exported ${total} to ${note.basename}`)
    } catch (error) {
      console.error(`Section Categories: could not export ${name}`, error)
      new Notice(`The ${name} sections could not be exported`)
    }
  }

  // A path in the usual folder for new notes, with a number added if the name is taken
  private async newNotePath(name: string): Promise<string> {
    const { fileManager, vault, workspace } = this.app
    const folder = fileManager.getNewFileParent(workspace.getActiveFile()?.path ?? "").path
    for (let number = 1; ; number++) {
      const path = normalizePath(`${folder}/${name}${number === 1 ? "" : ` ${number}`}.md`)
      if (!(await vault.adapter.exists(path))) return path
    }
  }

  // Saves open notes, so edits from the last couple of seconds are included in changes
  private async saveOpenNotes(): Promise<void> {
    const saves: Promise<void>[] = []
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof MarkdownView && leaf.view.file) saves.push(leaf.view.save())
    })
    await Promise.allSettled(saves)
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

  async addCategory(name: string): Promise<void> {
    const { categories } = this.settings
    const id = newCategoryId(
      name,
      categories.map((category) => category.id)
    )
    categories.push({ id, name, colour: nextColour(categories.map((category) => category.colour)) })
    await this.saveSettings()
  }

  // Moves a category one place up or down the list, which is also its order everywhere else
  async moveCategory(category: Category, step: 1 | -1): Promise<void> {
    const { categories } = this.settings
    const from = categories.indexOf(category)
    const to = from + step
    if (from === -1 || to < 0 || to >= categories.length) return
    categories.splice(from, 1)
    categories.splice(to, 0, category)
    await this.saveSettings()
  }

  // Moves tags that match no category to one that exists
  async moveUnmatchedTag(name: string, target: Category): Promise<void> {
    const { updated, failed } = await this.replaceInNotes(name, target.name)
    new Notice(`Moved ${name} to ${target.name} and updated ${countOf(updated, "note")}`)
    this.reportFailed(name, failed)
  }

  // Renames a category in the settings and in every note that uses it
  async renameCategory(category: Category, newName: string): Promise<void> {
    const oldName = category.name
    if (oldName === newName) return

    const { updated, failed } = await this.replaceInNotes(oldName, newName)
    category.name = newName
    this.updatePanelChoice(oldName, newName)
    await this.saveSettings()

    new Notice(`Renamed ${oldName} to ${newName} and updated ${countOf(updated, "note")}`)
    this.reportFailed(oldName, failed)
  }

  // Deletes a category from the settings, and keeps, removes or moves its tags in notes
  async deleteCategory(category: Category, action: TagAction): Promise<void> {
    const { name } = category
    let message = `Deleted ${name}`
    let failed: string[] = []

    if (action.type !== "keep") {
      const newName = action.type === "move" ? action.target.name : null
      const result = await this.replaceInNotes(name, newName)
      failed = result.failed
      message += ` and updated ${countOf(result.updated, "note")}`
      if (newName !== null) this.updatePanelChoice(name, newName)
    }

    this.settings.categories = this.settings.categories.filter((item) => item !== category)
    await this.saveSettings()

    new Notice(message)
    this.reportFailed(name, failed)
  }

  // Keeps the panel and the jump commands on the same sections when their category gets a different name
  private updatePanelChoice(oldName: string, newName: string): void {
    this.jumper.categoryRenamed(oldName, newName)
    for (const leaf of this.app.workspace.getLeavesOfType(PANEL_VIEW)) {
      if (leaf.view instanceof CategoryPanelView) leaf.view.categoryRenamed(oldName, newName)
    }
  }

  private reportFailed(oldName: string, failed: string[]): void {
    if (failed.length === 0) return
    // Stays on screen until clicked, as these notes still use the old name
    new Notice(`These notes could not be updated and still use ${oldName}:\n${failed.join("\n")}`, 0)
  }

  // Swaps a category's name in every note that uses it, or takes it out if the new name is null
  private async replaceInNotes(
    oldName: string,
    newName: string | null
  ): Promise<{ updated: number; failed: string[] }> {
    await this.saveOpenNotes()
    let updated = 0
    const failed: string[] = []
    for (const file of this.app.vault.getMarkdownFiles()) {
      try {
        // Checks first, so notes without the category are never written to
        const text = await this.app.vault.cachedRead(file)
        if (replaceCategoryInText(text, oldName, newName) === text) continue
        await this.app.vault.process(file, (current) => replaceCategoryInText(current, oldName, newName))
        updated++
      } catch (error) {
        console.error(`Section Categories: could not update ${file.path}`, error)
        failed.push(file.path)
      }
    }
    return { updated, failed }
  }

  // The sections the panel lists for a category, or null if it is not filtering that category
  filteredSections(name: string): Map<string, TaggedSection[]> | null {
    for (const leaf of this.app.workspace.getLeavesOfType(PANEL_VIEW)) {
      const filtered = leaf.view instanceof CategoryPanelView ? leaf.view.filteredSections(name) : null
      if (filtered) return filtered
    }
    return null
  }

  // Opens the panel on one category
  async showCategory(category: Category): Promise<void> {
    await this.openPanel()
    for (const leaf of this.app.workspace.getLeavesOfType(PANEL_VIEW)) {
      if (!(leaf.view instanceof CategoryPanelView)) continue
      leaf.view.select(category)
      // An old search could hide the section whose label was clicked
      leaf.view.clearFilters()
    }
  }

  // Opens the panel in the right sidebar, or shows it if it is already open
  async openPanel(): Promise<void> {
    const { workspace } = this.app
    let leaf = workspace.getLeavesOfType(PANEL_VIEW)[0]
    if (!leaf) {
      const rightLeaf = workspace.getRightLeaf(false)
      if (!rightLeaf) return
      await rightLeaf.setViewState({ type: PANEL_VIEW, active: true })
      leaf = rightLeaf
    }
    await workspace.revealLeaf(leaf)
  }

  // Redraws the colours in every open note, in both the editor and reading view, the panel
  // and the file explorer
  refreshAll(): void {
    this.explorerDots?.refresh()
    for (const leaf of this.app.workspace.getLeavesOfType(PANEL_VIEW)) {
      if (leaf.view instanceof CategoryPanelView) leaf.view.render()
    }
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (!(leaf.view instanceof MarkdownView)) return
      const view = (leaf.view.editor as unknown as { cm?: EditorView }).cm
      view?.dispatch({ effects: refreshEffect.of(null) })
      leaf.view.previewMode.rerender(true)
    })
  }

  rerenderReadingViews(path: string): void {
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof MarkdownView && leaf.view.file?.path === path) {
        leaf.view.previewMode.rerender(true)
      }
    })
  }

  async loadSettings(): Promise<void> {
    const saved = await this.loadData()
    this.settings = Object.assign(structuredClone(DEFAULT_SETTINGS), saved)

    // Categories saved by earlier versions have no id
    const takenIds = this.settings.categories.flatMap((category) => (category.id ? [category.id] : []))
    for (const category of this.settings.categories) {
      if (category.id) continue
      category.id = newCategoryId(category.name, takenIds)
      takenIds.push(category.id)
    }
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings)
    this.syncCategoryCommands()
    this.refreshAll()
  }
}
