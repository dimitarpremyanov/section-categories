import { App, Notice, Plugin, PluginSettingTab, Setting } from "obsidian"

interface Category {
  name: string
  colour: string
}

interface SectionCategoriesSettings {
  categories: Category[]
}

const DEFAULT_SETTINGS: SectionCategoriesSettings = {
  categories: [
    { name: "Criminal", colour: "#e5484d" },
    { name: "Tort", colour: "#3e63dd" },
    { name: "To revise", colour: "#f76b15" },
  ],
}

export default class SectionCategoriesPlugin extends Plugin {
  settings: SectionCategoriesSettings = structuredClone(DEFAULT_SETTINGS)

  async onload(): Promise<void> {
    await this.loadSettings()
    this.addSettingTab(new SectionCategoriesSettingTab(this.app, this))

    this.addCommand({
      id: "list-categories",
      name: "List categories",
      callback: () => {
        const names = this.settings.categories.map((category) => category.name).join(", ")
        new Notice(`Categories: ${names}`)
      },
    })
  }

  async loadSettings(): Promise<void> {
    const saved = await this.loadData()
    this.settings = Object.assign(structuredClone(DEFAULT_SETTINGS), saved)
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings)
  }
}

class SectionCategoriesSettingTab extends PluginSettingTab {
  plugin: SectionCategoriesPlugin

  constructor(app: App, plugin: SectionCategoriesPlugin) {
    super(app, plugin)
    this.plugin = plugin
  }

  display(): void {
    const { containerEl } = this
    containerEl.empty()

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
