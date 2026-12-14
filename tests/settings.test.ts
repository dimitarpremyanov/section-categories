import { describe, expect, it } from "vitest"
import { modals } from "./support/obsidian"
import { button, settle, startPlugin } from "./support/vault"

async function openSettings(notes: Record<string, string> = {}, saved: object | null = null) {
  const started = await startPlugin(notes, saved)
  const tab = started.plugin.settingTab
  tab.display()
  const row = (name: string) =>
    Array.from<HTMLElement>(tab.containerEl.querySelectorAll(".setting-item")).find(
      (el) => el.firstChild?.textContent === name
    )
  const bin = (name: string) => row(name)!.querySelector<HTMLElement>("[aria-label='Delete category']")!
  return { ...started, tab, row, bin }
}

function type(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event("input"))
}

const press = (el: HTMLElement, key: string, options = {}) =>
  el.dispatchEvent(new KeyboardEvent("keydown", { key, ...options }))

describe("adding a category", () => {
  it("explains a bad name and stays open, then adds a good one with Enter", async () => {
    const { plugin, tab, row } = await openSettings()
    button(tab.containerEl, "Add category")!.click()
    const modal = modals[0]
    const input = modal.contentEl.querySelector("input")
    press(input, "Enter")
    expect(modal.contentEl.textContent).toContain("Enter a name")
    type(input, "criminal")
    press(input, "Enter")
    expect(modal.contentEl.textContent).toContain("already a category")
    expect(modal.isOpen).toBe(true)

    type(input, " Contract ")
    press(input, "Enter")
    await settle()
    expect(modal.isOpen).toBe(false)
    expect(plugin.saved.categories[3]).toMatchObject({ id: "contract", name: "Contract" })
    expect(row("Contract")).toBeDefined()
  })

  it("does not submit while a word is still being composed", async () => {
    const { plugin, tab } = await openSettings()
    button(tab.containerEl, "Add category")!.click()
    const input = modals[0].contentEl.querySelector("input")
    type(input, "Contract")
    press(input, "Enter", { isComposing: true })
    await settle()
    expect(plugin.settings.categories).toHaveLength(3)
  })
})

describe("ordering categories", () => {
  it("moves them up and down, stopping at the ends", async () => {
    const { plugin, tab, row } = await openSettings()
    const arrow = (name: string, label: string) => row(name)!.querySelector<HTMLButtonElement>(`[aria-label='${label}']`)!
    const names = () => plugin.saved.categories.map((category: any) => category.name)
    expect(arrow("Criminal", "Move up").disabled).toBe(true)
    expect(arrow("To revise", "Move down").disabled).toBe(true)
    arrow("To revise", "Move up").click()
    await settle()
    expect(names()).toEqual(["Criminal", "To revise", "Tort"])
    arrow("Criminal", "Move down").click()
    await settle()
    expect(names()).toEqual(["To revise", "Criminal", "Tort"])
    expect(arrow("To revise", "Move up").disabled).toBe(true)
    expect(tab.containerEl.textContent.indexOf("To revise")).toBeLessThan(tab.containerEl.textContent.indexOf("Criminal"))
  })

  it("keeps hotkey commands working", async () => {
    const { plugin } = await openSettings()
    const before = plugin.commands.get("tag-section-tort")
    await plugin.moveCategory(plugin.settings.categories[1], -1)
    expect(plugin.commands.get("tag-section-tort")).toBe(before)
  })
})

describe("appearance", () => {
  it("saves the colour strength, and keeps the normal one for older settings", async () => {
    const { plugin, tab } = await openSettings({}, { categories: [] })
    const select = tab.containerEl.querySelector("select")
    expect(select.value).toBe("medium")
    select.value = "strong"
    select.dispatchEvent(new Event("change"))
    await settle()
    expect(plugin.saved.bandStrength).toBe("strong")
  })
})

describe("renaming a category", () => {
  it("updates notes and the list, and allows changing only capitals", async () => {
    const { notes, row } = await openSettings({ "a.md": "# A\n%% category: Tort %%" })
    button(row("Tort")!, "Rename")!.click()
    type(modals[0].contentEl.querySelector("input"), "TORT")
    button(modals[0].contentEl, "Rename")!.click()
    await settle()
    expect(notes["a.md"]).toBe("# A\n%% category: TORT %%")
    expect(row("TORT")).toBeDefined()
  })
})

describe("deleting a category", () => {
  const notes = () => ({
    "a.md": "# A\n%% category: Tort %%\n# B\n%% category: Tort %%",
    "b.md": "# C\n%% category: Tort %%",
  })

  it("says how much it is used, and does nothing when cancelled", async () => {
    const { plugin, bin } = await openSettings(notes())
    bin("Tort").click()
    expect(modals[0].contentEl.textContent).toContain("Used by 3 sections in 2 notes.")
    button(modals[0].contentEl, "Cancel")!.click()
    await settle()
    expect(plugin.settings.categories).toHaveLength(3)
  })

  it("keeps the tags unless told otherwise", async () => {
    const { bin, row, written } = await openSettings(notes())
    bin("Tort").click()
    button(modals[0].contentEl, "Delete category")!.click()
    await settle()
    expect(row("Tort")).toBeUndefined()
    expect(written).toEqual([])
  })

  it("does what is chosen in the list", async () => {
    const started = await openSettings(notes())
    started.bin("Tort").click()
    const select = modals[0].contentEl.querySelector("select")
    expect(Array.from<HTMLOptionElement>(select.options).map((option) => option.text)).toEqual([
      "Keep in notes",
      "Remove from notes",
      "Move to Criminal",
      "Move to To revise",
    ])
    select.value = "move:to-revise"
    select.dispatchEvent(new Event("change"))
    expect(modals[0].contentEl.textContent).toContain("will use To revise instead")
    button(modals[0].contentEl, "Delete category")!.click()
    await settle()
    expect(started.notes["b.md"]).toBe("# C\n%% category: To revise %%")
  })

  it("only asks to confirm when the category is unused or shares its name", async () => {
    const { bin } = await openSettings(notes(), {
      categories: [
        { name: "Tort", colour: "red" },
        { name: "Tort", colour: "blue" },
        { name: "Unused", colour: "green" },
      ],
    })
    bin("Unused").click()
    bin("Tort").click()
    expect(modals.map((modal) => modal.contentEl.querySelector("select"))).toEqual([null, null])
  })
})
