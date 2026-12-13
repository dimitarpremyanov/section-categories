// The pop up for naming a category, used when adding one and when renaming one

import { App, Modal, Setting } from "obsidian"

export interface NameModalOptions {
  title: string
  description: string
  buttonText: string
  initial: string
  // Returns the problem with a name, or null if it can be used
  validate: (name: string) => string | null
  onSubmit: (name: string) => Promise<void>
}

export class CategoryNameModal extends Modal {
  private options: NameModalOptions

  constructor(app: App, options: NameModalOptions) {
    super(app)
    this.options = options
  }

  onOpen(): void {
    const { title, description, buttonText, initial, validate, onSubmit } = this.options
    this.setTitle(title)

    let name = initial
    let submitting = false
    const submit = async (): Promise<void> => {
      if (submitting) return
      const problem = validate(name.trim())
      errorEl.setText(problem ?? "")
      if (problem) return
      submitting = true
      try {
        await onSubmit(name.trim())
      } finally {
        this.close()
      }
    }

    new Setting(this.contentEl)
      .setName("Name")
      .setDesc(description)
      .addText((text) => {
        text.setValue(initial).onChange((value) => {
          name = value
          errorEl.setText("")
        })
        text.inputEl.addEventListener("keydown", (event) => {
          // Enter also confirms a word in some keyboard languages, which should not submit
          if (event.key !== "Enter" || event.isComposing) return
          event.preventDefault()
          void submit()
        })
        text.inputEl.select()
      })
    const errorEl = this.contentEl.createDiv({ cls: "sc-name-error" })

    new Setting(this.contentEl).addButton((button) =>
      button
        .setButtonText(buttonText)
        .setCta()
        .onClick(() => void submit())
    )
  }

  onClose(): void {
    this.contentEl.empty()
  }
}
