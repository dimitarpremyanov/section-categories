import { App, PluginSettingTab, Setting } from "obsidian"
import type SectionCategoriesPlugin from "./main"
import { DeleteCategoryModal } from "./delete-modal"
import { CategoryNameModal } from "./name-modal"
import { categoryNameProblem, countOf, sameName } from "./sections"

export interface Category {
  // Never changes, so hotkeys keep working when the category is renamed
  id: string
  name: string
  colour: string
}

export interface SectionCategoriesSettings {
  categories: Category[]
  // Whether the panel shows the start of each section's text
  showPreviews: boolean
}

export const DEFAULT_SETTINGS: SectionCategoriesSettings = {
  categories: [
    { id: "criminal", name: "Criminal", colour: "#e5484d" },
    { id: "tort", name: "Tort", colour: "#3e63dd" },
    { id: "to-revise", name: "To revise", colour: "#f76b15" },
  ],
  showPreviews: true,
}

export class SectionCategoriesSettingTab extends PluginSettingTab {
  plugin: SectionCategoriesPlugin

  constructor(app: App, plugin: SectionCategoriesPlugin) {
    super(app, plugin)
    this.plugin = plugin
  }

  display(): void {
    const { containerEl } = this
    containerEl.empty()

    new Setting(containerEl)
      .setName("Categories")
      .setDesc(
        "Sections tagged with a category get its colour. Renaming a category also updates the notes that use it. To give a category a hotkey, search for its name in Obsidian's Hotkeys settings."
      )
      .setHeading()

    this.plugin.settings.categories.forEach((category) => {
      new Setting(containerEl)
        .setName(category.name)
        .addButton((button) => button.setButtonText("Rename").onClick(() => this.openRename(category)))
        .addColorPicker((picker) =>
          picker.setValue(category.colour).onChange(async (value) => {
            category.colour = value
            await this.plugin.saveSettings()
          })
        )
        .addExtraButton((button) =>
          button
            .setIcon("trash")
            .setTooltip("Delete category")
            .onClick(() => this.openDelete(category))
        )
    })

    new Setting(containerEl).addButton((button) =>
      button
        .setButtonText("Add category")
        .setCta()
        .onClick(() => this.openAdd())
    )

    new Setting(containerEl)
      .setName("Show text previews")
      .setDesc("Shows the start of each section's text in the category panel.")
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.showPreviews).onChange(async (value) => {
          this.plugin.settings.showPreviews = value
          await this.plugin.saveSettings()
        })
      )
  }

  private openAdd(): void {
    new CategoryNameModal(this.app, {
      title: "Add category",
      description: "You can change the colour afterwards.",
      buttonText: "Add",
      initial: "",
      validate: (name) => this.nameProblem(name),
      onSubmit: async (name) => {
        await this.plugin.addCategory(name)
        this.display()
      },
    }).open()
  }

  private openRename(category: Category): void {
    new CategoryNameModal(this.app, {
      title: `Rename ${category.name}`,
      description: "Every note that uses this category will be updated.",
      buttonText: "Rename",
      initial: category.name,
      validate: (name) => this.nameProblem(name, category),
      onSubmit: async (name) => {
        await this.plugin.renameCategory(category, name)
        this.display()
      },
    }).open()
  }

  private openDelete(category: Category): void {
    const { index, settings } = this.plugin
    const others = settings.categories.filter((item) => item !== category)
    // Earlier versions allowed two categories with the same name. They share their tags,
    // so deleting one must leave the tags alone for the other.
    const shared = others.some((item) => sameName(item.name, category.name))
    const sections = index.count(category.name)

    let description: string
    if (shared) {
      description = "Another category has the same name, so the tags in your notes will stay with that one."
    } else if (!index.ready) {
      description = "Your notes are still being read, so it is not known yet how many sections use this category."
    } else if (sections === 0) {
      description = "No sections use this category."
    } else {
      const notes = index.sectionsIn(category.name).size
      description = `Used by ${countOf(sections, "section")} in ${countOf(notes, "note")}.`
    }

    new DeleteCategoryModal(this.app, {
      category,
      description,
      askAboutTags: !shared && (!index.ready || sections > 0),
      targets: others,
      onDelete: async (action) => {
        await this.plugin.deleteCategory(category, action)
        this.display()
      },
    }).open()
  }

  // Ignores the category being renamed, so its capital letters can be changed
  private nameProblem(name: string, renaming?: Category): string | null {
    const others = this.plugin.settings.categories.filter((category) => category !== renaming)
    return categoryNameProblem(
      name,
      others.map((category) => category.name)
    )
  }
}
