import { describe, expect, it } from "vitest"
import { CategoryIndex } from "../src/index"
import { PANEL_VIEW } from "../src/panel"
import { modals } from "./support/obsidian"
import { button, settle, startPlugin } from "./support/vault"

async function openPanel(notes: Record<string, string>, saved: object | null = null) {
  const started = await startPlugin(notes, saved)
  const view = started.plugin.views.get(PANEL_VIEW)({ app: started.app })
  started.leaves[PANEL_VIEW] = [{ view }]
  view.render()
  const el: HTMLElement = view.contentEl
  const isActive = (name: string) => button(el, name)?.classList.contains("is-active")
  const items = () => Array.from(el.querySelectorAll(".sc-panel-item")).map((item) => item.textContent)
  return { ...started, view, el, isActive, items }
}

const notes = () => ({
  "a.md": "# One\n%% category: Crimnal %%\n# Two\n%% category: Criminal, Old %%",
  "b.md": "# Three\n%% category: Tort %%",
})

describe("the category panel", () => {
  it("shows the chosen category's sections", async () => {
    const { el, items } = await openPanel(notes())
    expect(items()).toEqual(["Two"])
    button(el, "Tort")!.click()
    expect(items()).toEqual(["Three"])
    button(el, "To revise")!.click()
    expect(el.textContent).toContain("No sections are tagged To revise yet")
  })

  it("switches to a category when its label is clicked in a note", async () => {
    const { plugin, el, isActive, items } = await openPanel(notes())
    button(el, "Unmatched tags")!.click()
    await plugin.showCategory(plugin.settings.categories[1])
    expect(isActive("Tort")).toBe(true)
    expect(items()).toEqual(["Three"])
  })

  it("says when notes are still being read", async () => {
    const { plugin, view, el } = await openPanel(notes())
    plugin.index = new CategoryIndex()
    view.render()
    expect(el.textContent).toContain("Reading your notes...")
    expect(button(el, "Unmatched tags")).toBeUndefined()
  })

  it("stays on the same category when it is renamed", async () => {
    const { plugin, el, isActive, items } = await openPanel(notes())
    button(el, "Tort")!.click()
    await plugin.renameCategory(plugin.settings.categories[1], "Torts")
    expect(isActive("Torts")).toBe(true)
    expect(items()).toEqual(["Three"])
  })

  it("remembers what was showing", async () => {
    const { view, items } = await openPanel(notes())
    await view.setState({ category: "Tort", unmatched: false }, {})
    expect(items()).toEqual(["Three"])
    await view.setState({ category: "Tort", unmatched: true }, {})
    expect(view.getState()).toEqual({ category: "Tort", unmatched: true })
    expect(items()).toEqual(["One", "Two"])
  })
})

describe("unmatched tags", () => {
  it("has no button when every tag matches", async () => {
    const { el } = await openPanel({ "b.md": notes()["b.md"] })
    expect(button(el, "Unmatched tags")).toBeUndefined()
  })

  it("moves a tag to a category", async () => {
    const started = await openPanel(notes())
    button(started.el, "Unmatched tags")!.click()
    expect(started.items()).toEqual(["One", "Two"])
    button(started.el, "Move to...")!.click()
    modals[0].onChooseItem(started.plugin.settings.categories[0])
    await settle()
    expect(started.notes["a.md"]).toBe("# One\n%% category: Criminal %%\n# Two\n%% category: Criminal, Old %%")
    started.view.render()
    expect(started.items()).toEqual(["Two"])
  })

  it("creates a category, then shows it once nothing is unmatched", async () => {
    const { plugin, el, isActive, items } = await openPanel({ "a.md": "# Two\n%% category: Old %%" })
    button(el, "Unmatched tags")!.click()
    button(el, "Create category")!.click()
    await settle()
    expect(plugin.settings.categories[3]).toMatchObject({ id: "old", name: "Old" })
    expect(button(el, "Unmatched tags")).toBeUndefined()
    expect(isActive("Old")).toBe(true)
    expect(items()).toEqual(["Two"])
  })

  it("does not jump back to unmatched tags when a new one appears later", async () => {
    const { view, el, setNote, items } = await openPanel({ "a.md": "# Two\n%% category: Old %%" })
    button(el, "Unmatched tags")!.click()
    setNote("a.md", "# Two\n%% category: Criminal %%")
    view.render()
    setNote("b.md", "# Three\n%% category: Typo %%")
    view.render()
    expect(button(el, "Unmatched tags")).toBeDefined()
    expect(items()).toEqual(["Two"])
  })

  it("still works when there are no categories at all", async () => {
    const { el } = await openPanel(notes(), { categories: [] })
    expect(button(el, "Create category")).toBeDefined()
    expect(button(el, "Move to...")).toBeUndefined()
  })
})
