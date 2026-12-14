import { describe, expect, it } from "vitest"
import { CategoryIndex } from "../src/index"
import { findJump } from "../src/jump"
import { PANEL_VIEW } from "../src/panel"
import { MarkdownView, TFile, notices } from "./support/obsidian"
import { button, settle, startPlugin } from "./support/vault"

const notes = () => ({
  "a.md": "intro\n# One\n%% category: Criminal, To revise %%\ntext\n## Inner\ntext\n# Two\n%% category: Tort %%",
  "b.md": "# Plain\ntext",
  "c.md": "# Three\n%% category: To revise %%\n# Four\n%% category: Criminal %%",
})

// Starts the plugin with one tab, which remembers the note, line and mode it is showing
async function openTab(path: string, line: number, mode = "source") {
  const started = await startPlugin(notes())
  const { app, plugin } = started
  let cursor = line
  const view: any = new MarkdownView()
  view.file = new TFile(path)
  view.getMode = () => mode
  view.getViewData = () => started.notes[view.file.path]
  view.editor = {
    getCursor: () => ({ line: cursor, ch: 0 }),
    setCursor: (position: any) => (cursor = position.line),
    scrollIntoView() {},
    focus() {},
  }
  const leaf = {
    view,
    async openFile(file: TFile) {
      await Promise.resolve()
      view.file = file
      cursor = 0
    },
  }
  Object.assign(app.workspace, {
    getActiveViewOfType: () => view,
    getMostRecentLeaf: () => leaf,
    getLeaf: () => leaf,
  })
  const run = async (id: string) => {
    plugin.commands.get(id).callback()
    await settle()
    return `${view.file.path}:${cursor}`
  }
  return {
    ...started,
    view,
    next: () => run("next-section"),
    previous: () => run("previous-section"),
    moveTo: (to: number) => (cursor = to),
  }
}

describe("findJump", () => {
  const at = (path: string, line: number) => ({ path, line, heading: "", level: 1, categories: [] })
  const sections = [at("a.md", 2), at("a.md", 8), at("c.md", 0)]

  it("moves by position and goes round at the ends", () => {
    expect(findJump(sections, at("a.md", 2), 1)).toBe(1)
    expect(findJump(sections, at("a.md", 9), 1)).toBe(2)
    expect(findJump(sections, at("c.md", 0), 1)).toBe(0)
    expect(findJump(sections, at("b.md", 5), -1)).toBe(1)
    expect(findJump(sections, at("a.md", 5), -1)).toBe(0)
    expect(findJump(sections, at("a.md", 2), -1)).toBe(2)
  })

  it("starts at the nearest end without a note open", () => {
    expect(findJump(sections, null, 1)).toBe(0)
    expect(findJump(sections, null, -1)).toBe(2)
  })
})

describe("jumping between sections", () => {
  it("follows the current section's category across notes and round again", async () => {
    const { next, previous } = await openTab("a.md", 3)
    expect(await next()).toBe("c.md:2")
    expect(notices.at(-1)).toBe("Criminal: 2 of 2")
    expect(await next()).toBe("a.md:1")
    expect(await previous()).toBe("c.md:2")
  })

  it("uses the parent's category inside an untagged subsection", async () => {
    const { next } = await openTab("a.md", 5)
    expect(await next()).toBe("c.md:2")
  })

  it("follows a category chosen in the panel, even through sections with several", async () => {
    const { app, plugin, leaves, next } = await openTab("a.md", 7)
    const panel = plugin.views.get(PANEL_VIEW)({ app })
    leaves[PANEL_VIEW] = [{ view: panel }]
    panel.render()
    button(panel.contentEl, "To revise")!.click()
    expect(await next()).toBe("c.md:0")
    expect(await next()).toBe("a.md:1")
    expect(await next()).toBe("c.md:0")
    expect(notices.at(-1)).toBe("To revise: 2 of 2")
  })

  it("follows the category of a section opened from the panel", async () => {
    const { app, plugin, leaves, view, next } = await openTab("b.md", 0)
    const panel = plugin.views.get(PANEL_VIEW)({ app })
    leaves[PANEL_VIEW] = [{ view: panel }]
    await panel.setState({ category: "To revise" }, {})
    panel.contentEl.querySelector(".sc-panel-item").click()
    await settle()
    expect(view.file.path).toBe("a.md")
    expect(await next()).toBe("c.md:0")
  })

  describe("with filters on in the panel", () => {
    async function openFiltered(path: string, line: number) {
      const started = await openTab(path, line)
      const { app, plugin, leaves, setNote } = started
      setNote("d.md", "# Five\n%% category: To revise, Criminal %%")
      const panel = plugin.views.get(PANEL_VIEW)({ app })
      leaves[PANEL_VIEW] = [{ view: panel }]
      await panel.setState({ category: "Criminal" }, {})
      const el: HTMLElement = panel.contentEl
      const type = (text: string) => {
        const input = el.querySelector("input")!
        input.value = text
        input.dispatchEvent(new Event("input"))
      }
      const alsoToRevise = () => button(el.querySelector<HTMLElement>(".sc-panel-also")!, "To revise")!.click()
      return { ...started, el, type, alsoToRevise }
    }

    it("goes through only the sections with every category", async () => {
      const { alsoToRevise, next, previous } = await openFiltered("a.md", 7)
      // Starts from a Tort section, but the filters were used last
      alsoToRevise()
      expect(await next()).toBe("d.md:0")
      expect(notices.at(-1)).toBe("Criminal (filtered): 2 of 2")
      expect(await next()).toBe("a.md:1")
      expect(await previous()).toBe("d.md:0")
    })

    it("goes through only the sections matching the search", async () => {
      const { type, next } = await openFiltered("a.md", 1)
      type("four")
      expect(await next()).toBe("c.md:2")
      expect(await next()).toBe("c.md:2")
      expect(notices.at(-1)).toBe("Criminal (filtered): 1 of 1")
    })

    it("goes through everything again once the filters are cleared", async () => {
      const { el, alsoToRevise, next } = await openFiltered("a.md", 1)
      alsoToRevise()
      button(el, "Clear")!.click()
      expect(await next()).toBe("c.md:2")
      expect(notices.at(-1)).toBe("Criminal: 2 of 3")
    })

    it("does not filter other categories", async () => {
      const { alsoToRevise, next, moveTo } = await openFiltered("a.md", 1)
      alsoToRevise()
      await next()
      await next()
      moveTo(7)
      await next()
      expect(notices.at(-1)).toBe("Tort: 1 of 1")
    })

    it("says so when nothing matches", async () => {
      const { type, next } = await openFiltered("a.md", 1)
      type("nothing like this")
      expect(await next()).toBe("a.md:1")
      expect(notices.at(-1)).toContain("No Criminal sections match")
    })
  })

  it("switches category when the cursor moves to a different one", async () => {
    const { next, moveTo } = await openTab("c.md", 2)
    expect(await next()).toBe("a.md:1")
    moveTo(7)
    expect(await next()).toBe("a.md:6")
    expect(notices.at(-1)).toBe("Tort: 1 of 1")
  })

  it("carries on after the category is removed from the section just visited", async () => {
    const { plugin, setNote, next } = await openTab("b.md", 1)
    setNote("d.md", "# Five\n%% category: To revise %%")
    plugin.jumper.choose("To revise")
    expect(await next()).toBe("c.md:0")
    setNote("c.md", "# Three\n%% category: Criminal %%\n# Four\n%% category: Criminal %%")
    expect(await next()).toBe("d.md:0")
    setNote("d.md", "# Five")
    expect(await next()).toBe("a.md:1")
    setNote("a.md", "intro\n# One\n%% category: Criminal %%")
    await next()
    expect(notices.at(-1)).toBe("No sections are tagged To revise")
  })

  it("carries on with the last category from an untagged section", async () => {
    const { view, next, moveTo } = await openTab("c.md", 2)
    await next()
    view.file = new TFile("b.md")
    moveTo(1)
    expect(await next()).toBe("c.md:2")
  })

  it("explains what to do when there is no category to follow", async () => {
    const { next } = await openTab("b.md", 1)
    expect(await next()).toBe("b.md:1")
    expect(notices.at(-1)).toContain("Put your cursor in a tagged section first")
  })

  it("works in reading view, which has no cursor", async () => {
    const { plugin, view, next } = await openTab("b.md", 0, "preview")
    plugin.jumper.choose("To revise")
    await next()
    expect(view.file.path).toBe("c.md")
    await next()
    expect(view.file.path).toBe("a.md")
  })

  it("uses edits that have not been saved yet", async () => {
    const { view, next } = await openTab("a.md", 4)
    const typed = "new line\n" + notes()["a.md"] + "\n# Five\n%% category: Criminal %%"
    view.getViewData = () => typed
    expect(await next()).toBe("a.md:9")
  })

  it("keeps following a category after it is renamed", async () => {
    const { plugin, next } = await openTab("b.md", 1)
    plugin.jumper.choose("To revise")
    await plugin.renameCategory(plugin.settings.categories[2], "Revise")
    expect(await next()).toBe("c.md:0")
    expect(notices.at(-1)).toBe("Revise: 2 of 2")
  })

  it("ignores extra presses while a note is opening", async () => {
    const { plugin, next } = await openTab("a.md", 1)
    plugin.commands.get("next-section").callback()
    expect(await next()).toBe("c.md:2")
  })

  it("asks to wait while notes are still being read", async () => {
    const { plugin, next } = await openTab("a.md", 1)
    plugin.index = new CategoryIndex()
    expect(await next()).toBe("a.md:1")
    expect(notices.at(-1)).toContain("still being read")
  })
})
