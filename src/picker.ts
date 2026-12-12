// The pop up list for choosing a category, with a colour dot next to each name

import { App, FuzzyMatch, FuzzySuggestModal } from "obsidian"
import type { Category } from "./settings"
import { sameName } from "./sections"

export class CategoryPickerModal extends FuzzySuggestModal<Category> {
  private categories: Category[]
  private current: string[]
  private onPick: (category: Category) => void

  constructor(
    app: App,
    categories: Category[],
    current: string[],
    placeholder: string,
    onPick: (category: Category) => void
  ) {
    super(app)
    this.categories = categories
    this.current = current
    this.onPick = onPick
    this.setPlaceholder(placeholder)
  }

  getItems(): Category[] {
    return this.categories
  }

  getItemText(category: Category): string {
    return category.name
  }

  renderSuggestion(match: FuzzyMatch<Category>, el: HTMLElement): void {
    const category = match.item
    el.addClass("sc-suggestion")
    const swatch = el.createSpan({ cls: "sc-swatch" })
    swatch.style.setProperty("--sc-colour", category.colour)
    el.createSpan({ text: category.name })
    if (this.current.some((name) => sameName(name, category.name))) {
      el.createSpan({ cls: "sc-ticked", text: "✓" })
    }
  }

  onChooseItem(category: Category): void {
    this.onPick(category)
  }
}
