import { App, PluginSettingTab, Setting } from "obsidian"
import type SectionCategoriesPlugin from "./main"

export interface Category {
  name: string
  colour: string
}

export interface SectionCategoriesSettings {
  categories: Category[]
}

export const DEFAULT_SETTINGS: SectionCategoriesSettings = {
  categories: [
    { name: "Criminal", colour: "#e5484d" },
    { name: "Tort", colour: "#3e63dd" },
    { name: "To revise", colour: "#f76b15" },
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
        "Sections tagged with a category get its colour. Renaming a category does not update notes that already use the old name."
      )
      .setHeading()

    this.plugin.settings.categories.forEach((category, index) => {
      new Setting(containerEl)
        .setName(`Category ${index + 1}`)
        .addText((text) =>
          text.setValue(category.name).onChange(async (value) => {
            category.name = value
            await this.plugin.saveSettings()
          })
        )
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
        .onClick(async () => {
          this.plugin.settings.categories.push({ name: "New category", colour: "#888888" })
          await this.plugin.saveSettings()
          this.display()
        })
    )
  }
}
