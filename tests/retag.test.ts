import { afterEach, describe, expect, it, vi } from "vitest"
import { PANEL_VIEW } from "../src/panel"
import { setCategoriesInText } from "../src/sections"
import { MarkdownView, TFile, menus, modals, notices, undoButtons } from "./support/obsidian"
import { button, settle, startPlugin } from "./support/vault"

describe("setCategoriesInText", () => {
  const target = { heading: "A", line: 0, level: 1, categories: ["Tort"] }
  const set = (text: string, categories: string[], changes = {}) =>
    setCategoriesInText(text, { ...target, ...changes }, categories)

  it("changes, removes and adds a marker", () => {
    expect(set("# A\n%% category: Tort %%\ntext", ["X", "Y"])?.text).toBe("# A\n%% category: X, Y %%\ntext")
    expect(set("# A\n%% category: Tort %%\ntext", [])?.text).toBe("# A\ntext")
    expect(set("# A\ntext", ["X"], { categories: [] })?.text).toBe("# A\n%% category: X %%\ntext")
  })

  it("keeps Windows line endings, and can put back what it removed", () => {
    for (const text of ["# A\r\n%% category: Tort %%\r\ntext", "intro\r\n# A\r\n%% category: Tort %%"]) {
      const line = text.startsWith("#") ? 0 : 1
      const removed = set(text, [], { line })!
      expect(removed.text).not.toContain("category")
      expect(set(removed.text, ["Tort"], { line, categories: [] })?.text).toBe(text)
    }
  })

  it("finds a section that has moved", () => {
    expect(set("new\n\n# A\n%% category: Tort %%", [])).toEqual({ text: "new\n\n# A", line: 2 })
  })

  it("uses the line to tell apart sections that look the same", () => {
    const twins = "# A\n%% category: Tort %%\n# A\n%% category: Tort %%"
    expect(set(twins, [], { line: 2 })?.text).toBe("# A\n%% category: Tort %%\n# A")
    expect(set("new\n" + twins, [], { line: 0 })).toBeNull()
  })

  it("gives up if the section has changed", () => {
    for (const text of ["", "# B\n%% category: Tort %%", "## A\n%% category: Tort %%", "# A\n%% category: X %%"]) {
      expect(set(text, [])).toBeNull()
    }
  })
})

describe("right-clicking a section in the panel", () => {
  const notes = () => ({
    "a.md": "# Theft\n%% category: Criminal, To revise %%\ntext",
    "b.md": "# Typo\n%% category: Crimnal %%",
  })

  async function open() {
    const started = await startPlugin(notes())
    const panel = started.plugin.views.get(PANEL_VIEW)({ app: started.app })
    started.leaves[PANEL_VIEW] = [{ view: panel }]
    panel.render()
    const el: HTMLElement = panel.contentEl
    const choose = async (title: string) => {
      const event = new MouseEvent("contextmenu", { cancelable: true })
      el.querySelector(".sc-panel-item")!.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
      menus.at(-1)!.get(title)!()
      await settle()
    }
    const pick = async (index: number) => {
      modals.at(-1).onChooseItem(started.plugin.settings.categories[index])
      await settle()
    }
    return { ...started, panel, el, choose, pick }
  }

  afterEach(() => vi.restoreAllMocks())

  it("removes only the category it is listed under", async () => {
    const { notes, el, choose } = await open()
    button(el, "To revise")!.click()
    await choose("Remove To revise")
    expect(notes["a.md"]).toBe("# Theft\n%% category: Criminal %%\ntext")
    expect(notices).toEqual(["Theft is now tagged Criminal. "])
  })

  it("changes or adds a category", async () => {
    const { notes, panel, choose, pick } = await open()
    await choose("Change category...")
    await pick(1)
    expect(notes["a.md"]).toBe("# Theft\n%% category: Tort %%\ntext")
    await panel.setState({ category: "Tort" }, {})
    await choose("Add extra category...")
    await pick(0)
    expect(notes["a.md"]).toBe("# Theft\n%% category: Tort, Criminal %%\ntext")
  })

  it("removes an unmatched tag", async () => {
    const { notes, el, choose } = await open()
    button(el, "Unmatched tags")!.click()
    await choose("Remove Crimnal")
    expect(notes["b.md"]).toBe("# Typo")
    expect(notices).toEqual(["Typo no longer has any categories. "])
  })

  it("can be undone, even if the section has moved since", async () => {
    const started = await open()
    await started.choose("Remove Criminal")
    started.setNote("a.md", "new line\n" + started.notes["a.md"])
    undoButtons[0].click()
    await settle()
    expect(started.notes["a.md"]).toBe("new line\n# Theft\n%% category: Criminal, To revise %%\ntext")
  })

  it("includes typing that was not saved yet", async () => {
    const started = await open()
    const view = new MarkdownView()
    view.file = new TFile("a.md")
    view.save = async () => void (started.notes["a.md"] += " just typed")
    started.leaves.markdown = [{ view }]
    await started.choose("Remove Criminal")
    expect(started.notes["a.md"]).toBe("# Theft\n%% category: To revise %%\ntext just typed")
  })

  it("leaves the note alone and says so if the section has changed", async () => {
    const { notes, written, choose } = await open()
    notes["a.md"] = "# Robbery\n%% category: Criminal %%"
    await choose("Remove Criminal")
    expect(written).toEqual([])
    expect(notices[0]).toContain("Theft could not be changed")
  })

  it("says so if the note cannot be changed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { locked, choose } = await open()
    locked.add("a.md")
    await choose("Remove Criminal")
    expect(notices).toHaveLength(1)
    expect(notices[0]).toContain("Theft could not be changed")
  })
})
