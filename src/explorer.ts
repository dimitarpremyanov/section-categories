// Draws a dot for each of a note's categories next to its name in the file explorer

import { App, debounce } from "obsidian"
import type { CategoryIndex } from "./index"
import { sameName } from "./sections"
import type { Category } from "./settings"

// The file explorer is not part of Obsidian's public API, so every part of it is treated as
// possibly missing. If a future version changes it, the dots disappear but nothing breaks.
interface ExplorerView {
  fileItems?: Record<string, { selfEl?: HTMLElement } | undefined>
}

const DOTS_CLASS = "sc-explorer-dots"

export class ExplorerDots {
  // What is currently drawn on each row, so rows that have not changed are skipped
  private drawn = new Map<HTMLElement, { key: string; dots: HTMLElement }>()
  private stopListening: () => void
  // Waits until edits pause before redrawing, so typing in a note does not check every row on every key
  readonly scheduleRefresh = debounce(() => this.refresh(), 300, true)

  constructor(
    private app: App,
    private index: CategoryIndex,
    private categories: () => Category[]
  ) {
    this.stopListening = index.onChange(() => this.scheduleRefresh())
  }

  refresh(): void {
    const rows = new Set<HTMLElement>()
    for (const leaf of this.app.workspace.getLeavesOfType("file-explorer")) {
      const items = (leaf.view as unknown as ExplorerView).fileItems ?? {}
      for (const [path, item] of Object.entries(items)) {
        if (!item?.selfEl) continue
        rows.add(item.selfEl)
        this.draw(item.selfEl, path)
      }
    }
    // Forgets rows whose notes were deleted or whose file explorer was closed
    for (const row of this.drawn.keys()) {
      if (!rows.has(row)) this.drawn.delete(row)
    }
  }

  // Removes every dot, for when the plugin is turned off
  destroy(): void {
    this.stopListening()
    this.scheduleRefresh.cancel()
    for (const { dots } of this.drawn.values()) dots.remove()
    this.drawn.clear()
  }

  private draw(row: HTMLElement, path: string): void {
    const used = this.index.categoriesIn(path)
    // Follows the order in settings, and leaves out tags that no longer match a category
    const categories =
      used.length === 0 ? [] : this.categories().filter((category) => used.some((name) => sameName(name, category.name)))
    const key = JSON.stringify(categories.map((category) => [category.name, category.colour]))

    const existing = this.drawn.get(row)
    if (existing?.key === key && existing.dots.parentElement === row) return
    existing?.dots.remove()
    this.drawn.delete(row)
    if (categories.length === 0) return

    const dots = row.createSpan({ cls: DOTS_CLASS })
    dots.setAttribute("aria-label", categories.map((category) => category.name).join(", "))
    for (const category of categories) {
      dots.createSpan({ cls: "sc-explorer-dot" }).style.setProperty("--sc-colour", category.colour)
    }
    this.drawn.set(row, { key, dots })
  }
}
