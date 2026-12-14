import { afterEach, describe, expect, it, vi } from "vitest"
import { startPlugin } from "./support/vault"

async function openExplorer(notes: Record<string, string>) {
  const started = await startPlugin(notes)
  const fileItems: Record<string, any> = {}
  for (const path of Object.keys(notes)) fileItems[path] = { selfEl: document.createElement("div") }
  started.leaves["file-explorer"] = [{ view: { fileItems } }]
  started.plugin.refreshAll()
  const dots = (path: string) =>
    Array.from<HTMLElement>(fileItems[path].selfEl.querySelectorAll(".sc-dot")).map((dot) =>
      dot.style.getPropertyValue("--sc-colour")
    )
  return { ...started, fileItems, dots }
}

const RED = "#e5484d"
const BLUE = "#3e63dd"

afterEach(() => vi.useRealTimers())

describe("file explorer dots", () => {
  it("shows one dot per category, in the order used in settings", async () => {
    const { dots, fileItems } = await openExplorer({
      "a.md": "# A\n%% category: tort, Typo %%\n# B\n%% category: Criminal, Tort %%",
      "b.md": "# C",
    })
    expect(dots("a.md")).toEqual([RED, BLUE])
    expect(fileItems["a.md"].selfEl.firstChild.getAttribute("aria-label")).toBe("Criminal, Tort")
    expect(fileItems["b.md"].selfEl.childElementCount).toBe(0)
  })

  it("follows colour changes without adding dots twice", async () => {
    const { plugin, dots } = await openExplorer({ "a.md": "# A\n%% category: Tort %%" })
    plugin.settings.categories[1].colour = "green"
    await plugin.saveSettings()
    expect(dots("a.md")).toEqual(["green"])
  })

  it("can be turned off and on again in settings", async () => {
    const { plugin, dots } = await openExplorer({ "a.md": "# A\n%% category: Tort %%" })
    plugin.settings.showExplorerDots = false
    await plugin.saveSettings()
    expect(dots("a.md")).toEqual([])
    plugin.settings.showExplorerDots = true
    await plugin.saveSettings()
    expect(dots("a.md")).toEqual([BLUE])
  })

  it("waits for a pause in typing before redrawing", async () => {
    const { setNote, dots } = await openExplorer({ "a.md": "# A" })
    vi.useFakeTimers()
    setNote("a.md", "# A\n%% category: Tort %%")
    expect(dots("a.md")).toEqual([])
    vi.advanceTimersByTime(300)
    expect(dots("a.md")).toEqual([BLUE])
  })

  it("removes the dots when the plugin is turned off, even mid-update", async () => {
    const { plugin, setNote, dots } = await openExplorer({ "a.md": "# A\n%% category: Tort %%" })
    vi.useFakeTimers()
    setNote("a.md", "# A\n%% category: Criminal %%")
    plugin.unload()
    vi.advanceTimersByTime(1000)
    expect(dots("a.md")).toEqual([])
  })

  it("does nothing if Obsidian changes how the file explorer works", async () => {
    const { plugin, leaves } = await openExplorer({ "a.md": "# A\n%% category: Tort %%" })
    leaves["file-explorer"] = [{ view: {} }, { view: { fileItems: { "a.md": {} } } }]
    expect(() => plugin.refreshAll()).not.toThrow()
  })
})
