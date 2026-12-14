// The coloured category labels shown beside a heading, in live preview and reading view

import type { Category } from "./settings"

export type FindCategory = (name: string) => Category | null
export type OpenCategory = (category: Category) => void

// The categories that match a section's names. Names that match nothing are left out.
export function matchCategories(names: string[], find: FindCategory): Category[] {
  const found = names.map(find).filter((category): category is Category => category !== null)
  return Array.from(new Set(found))
}

export function createLabels(document: Document, categories: Category[], open: OpenCategory): HTMLElement {
  const labels = document.createElement("span")
  labels.className = "sc-labels"
  for (const category of categories) {
    const label = document.createElement("span")
    label.className = "sc-label"
    label.textContent = category.name
    label.style.setProperty("--sc-colour", category.colour)
    label.setAttribute("role", "button")
    label.setAttribute("aria-label", `Show ${category.name} in the category panel`)
    // Stops the click from also moving the cursor or folding the heading
    label.addEventListener("mousedown", (event) => event.preventDefault())
    label.addEventListener("click", (event) => {
      event.preventDefault()
      event.stopPropagation()
      open(category)
    })
    labels.appendChild(label)
  }
  return labels
}
