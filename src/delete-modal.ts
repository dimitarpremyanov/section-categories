// The pop up for deleting a category, which asks what to do with the tags already in notes

import { App, Modal, Setting } from "obsidian"
import type { Category } from "./settings"

export type TagAction = { type: "keep" } | { type: "remove" } | { type: "move"; target: Category }

export interface DeleteModalOptions {
  category: Category
  description: string
  // Whether there are tags to decide about. If not, this is just a confirmation.
  askAboutTags: boolean
  // The categories that tags can be moved to
  targets: Category[]
  onDelete: (action: TagAction) => Promise<void>
}

const MOVE_PREFIX = "move:"

export class DeleteCategoryModal extends Modal {
  private options: DeleteModalOptions

  constructor(app: App, options: DeleteModalOptions) {
    super(app)
    this.options = options
  }

  onOpen(): void {
    const { category, description, askAboutTags, targets, onDelete } = this.options
    this.setTitle(`Delete ${category.name}?`)
    this.contentEl.createEl("p", { text: description })

    // Keeping the tags changes no notes, so it is the starting choice
    let action: TagAction = { type: "keep" }

    if (askAboutTags) {
      const setting = new Setting(this.contentEl).setName("Existing tags")
      const describe = (): void => {
        setting.setDesc(describeAction(action, category))
      }
      setting.addDropdown((dropdown) => {
        dropdown.addOption("keep", "Keep in notes")
        dropdown.addOption("remove", "Remove from notes")
        for (const target of targets) dropdown.addOption(MOVE_PREFIX + target.id, `Move to ${target.name}`)
        dropdown.setValue("keep").onChange((value) => {
          const target = targets.find((item) => MOVE_PREFIX + item.id === value)
          if (target) action = { type: "move", target }
          else action = value === "remove" ? { type: "remove" } : { type: "keep" }
          describe()
        })
      })
      describe()
    }

    let deleting = false
    new Setting(this.contentEl)
      .addButton((button) => button.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((button) =>
        button
          .setButtonText("Delete category")
          .setWarning()
          .onClick(async () => {
            if (deleting) return
            deleting = true
            try {
              await onDelete(action)
            } finally {
              this.close()
            }
          })
      )
  }

  onClose(): void {
    this.contentEl.empty()
  }
}

function describeAction(action: TagAction, category: Category): string {
  if (action.type === "move") return `Tagged sections will use ${action.target.name} instead. This cannot be undone.`
  if (action.type === "remove") return "The tags will be removed, but the rest of each note stays the same. This cannot be undone."
  return `The sections lose their colour and are listed under "Unmatched tags" in the category panel. Adding a category called ${category.name} again brings the colour back.`
}
