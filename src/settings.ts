import { App, PluginSettingTab, Setting } from "obsidian"
import type SectionCategoriesPlugin from "./main"
import { CategoryNameModal } from "./name-modal"
import { categoryNameProblem, newCategoryId } from "./sections"

export interface Category {
  // Never changes, so hotkeys keep working when the category is renamed
  id: string
  name: string
  colour: string
}

export interface SectionCategoriesSettings {
  categories: Category[]
}

export const DEFAULT_SETTINGS: SectionCategoriesSettings = {
  categories: [
    { id: "criminal", name: "Criminal", colour: "#e5484d" },
    { id: "tort", name: "Tort", colour: "#3e63dd" },
    { id: "to-revise", name: "To revise", colour: "#f76b15" },
  ],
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

    this.plugin.settings.categories.forEach((category, index) => {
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
            .onClick(async () => {
              this.plugin.settings.categories.splice(index, 1)
              await this.plugin.saveSettings()
              this.display()
            })
        )
    })

    new Setting(containerEl).addButton((button) =>
      button
        .setButtonText("Add category")
        .setCta()
        .onClick(() => this.openAdd())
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
        const { categories } = this.plugin.settings
        const id = newCategoryId(
          name,
          categories.map((category) => category.id)
        )
        categories.push({ id, name, colour: "#888888" })
        await this.plugin.saveSettings()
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

  // Ignores the category being renamed, so its capital letters can be changed
  private nameProblem(name: string, renaming?: Category): string | null {
    const others = this.plugin.settings.categories.filter((category) => category !== renaming)
    return categoryNameProblem(
      name,
      others.map((category) => category.name)
    )
  }
}
