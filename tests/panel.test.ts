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
  const items = () => Array.from(el.querySelectorAll(".sc-panel-heading")).map((item) => item.textContent)
  const previews = () => Array.from(el.querySelectorAll(".sc-panel-preview")).map((item) => item.textContent)
  return { ...started, view, el, isActive, items, previews }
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

  it("shows the start of each section's text, unless turned off in settings", async () => {
    const { plugin, previews } = await openPanel({ "a.md": "# A\n%% category: Criminal %%\nSome **text**\n# B\n%% category: Criminal %%" })
    expect(previews()).toEqual(["Some text"])
    plugin.settingTab.display()
    document.body.append(plugin.settingTab.containerEl)
    const rows = Array.from<HTMLElement>(plugin.settingTab.containerEl.querySelectorAll(".setting-item"))
    const row = rows.find((el) => el.firstChild?.textContent === "Show text previews")!
    const toggle = row.querySelector<HTMLInputElement>("input[type=checkbox]")!
    expect(toggle.checked).toBe(true)
    toggle.click()
    await settle()
    expect(previews()).toEqual([])
    expect(plugin.saved.showPreviews).toBe(false)
  })

  it("shows previews for settings saved before they existed", async () => {
    const saved = { categories: [{ id: "x", name: "X", colour: "red" }] }
    const { previews } = await openPanel({ "a.md": "# A\n%% category: X %%\ntext" }, saved)
    expect(previews()).toEqual(["text"])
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

describe("narrowing down the panel", () => {
  const notes = () => ({
    "Crime/Theft Act.md": "# Dishonesty\n%% category: Criminal, To revise %%\n# Appropriation\n%% category: Criminal %%",
    "Overlap.md": "# Assault\n%% category: Criminal, Tort %%\n# Battery\n%% category: criminal, tort, to revise %%",
  })

  async function open() {
    const started = await openPanel(notes())
    const { el } = started
    document.body.append(el)
    const input = el.querySelector("input")!
    const type = (text: string) => {
      input.value = text
      input.dispatchEvent(new Event("input"))
    }
    const also = (name: string) => button(el.querySelector(".sc-panel-also") ?? document.createElement("div"), name)
    const summary = () => el.querySelector(".sc-panel-summary")?.firstChild?.textContent
    return { ...started, input, type, also, summary }
  }

  it("searches headings and note names, with words in any order", async () => {
    const { type, items, summary } = await open()
    expect(summary()).toBe("4 sections")
    type("  DISHON ")
    expect(items()).toEqual(["Dishonesty"])
    expect(summary()).toBe("1 of 4 sections")
    type("approp theft")
    expect(items()).toEqual(["Appropriation"])
    type("crime/")
    expect(items()).toEqual(["Dishonesty", "Appropriation"])
  })

  it("ignores accents", async () => {
    const { setNote, view, type, items } = await open()
    setNote("a.md", "# Résumé\n%% category: Criminal %%")
    view.render()
    type("resume")
    expect(items()).toEqual(["Résumé"])
  })

  it("keeps the search box in place while typing and when notes change", async () => {
    const { el, view, input, type } = await open()
    input.focus()
    type("a")
    view.render()
    expect(el.querySelector("input")).toBe(input)
    expect(document.activeElement).toBe(input)
  })

  it("combines categories, and can be turned off again", async () => {
    const { also, items, summary } = await open()
    also("To revise")!.click()
    expect(items()).toEqual(["Dishonesty", "Battery"])
    expect(summary()).toBe("2 of 4 sections")
    also("Tort")!.click()
    expect(items()).toEqual(["Battery"])
    also("To revise")!.click()
    expect(items()).toEqual(["Assault", "Battery"])
  })

  it("only offers categories that would leave something to show", async () => {
    const { el, setNote, view, also } = await open()
    setNote("Overlap.md", "# Assault\n%% category: Criminal, Tort %%")
    view.render()
    also("To revise")!.click()
    expect(also("Tort")).toBeUndefined()
    setNote("Overlap.md", "")
    setNote("Crime/Theft Act.md", "# Dishonesty\n%% category: Criminal %%")
    view.render()
    // Still there, so it can be turned off
    expect(also("To revise")).toBeDefined()
    expect(el.textContent).toContain("No sections match")
  })

  it("clears the search and filters together", async () => {
    const { el, input, type, also, items } = await open()
    also("Tort")!.click()
    type("nothing like this")
    expect(items()).toEqual([])
    button(el, "Clear")!.click()
    expect(input.value).toBe("")
    expect(items()).toHaveLength(4)
  })

  it("keeps the search but not the filters when another category is chosen", async () => {
    const { el, input, type, also, items } = await open()
    type("overlap")
    also("To revise")!.click()
    button(el, "Tort")!.click()
    expect(input.value).toBe("overlap")
    expect(items()).toEqual(["Assault", "Battery"])
  })

  it("shows everything when a label is clicked in a note", async () => {
    const { plugin, input, type, items } = await open()
    type("nothing like this")
    await plugin.showCategory(plugin.settings.categories[1])
    expect(input.value).toBe("")
    expect(items()).toEqual(["Assault", "Battery"])
  })

  it("hides the search box when there is nothing to search", async () => {
    const { el, setNote, view } = await openPanel({ "a.md": "# A\n%% category: Typo %%" })
    const row = el.querySelector<HTMLElement>(".sc-panel-search")!
    expect(row.hidden).toBe(true)
    button(el, "Unmatched tags")!.click()
    expect(row.hidden).toBe(true)
    setNote("a.md", "# A\n%% category: Criminal %%")
    view.render()
    expect(row.hidden).toBe(false)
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
