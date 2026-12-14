import { afterEach, describe, expect, it, vi } from "vitest"
import { MarkdownView, TFile, notices } from "./support/obsidian"
import { startPlugin } from "./support/vault"

// A stand-in for Obsidian's editor. "|" in the text marks the cursor.
class Editor {
  private text: string
  private line: number
  constructor(text: string) {
    this.line = text.slice(0, text.indexOf("|")).split("\n").length - 1
    this.text = text.replace("|", "")
  }
  getValue = () => this.text
  getCursor = () => ({ line: this.line, ch: 0 })
  getLine = (line: number) => this.text.split("\n")[line]
  replaceRange(added: string, from: any, to = from) {
    const offset = (pos: any) =>
      this.text
        .split("\n")
        .slice(0, pos.line)
        .reduce((total, line) => total + line.length + 1, 0) + pos.ch
    this.text = this.text.slice(0, offset(from)) + added + this.text.slice(offset(to))
  }
}

const notesUsingTort = () => ({
  "a.md": "# A\n%% category: Tort, Criminal %%\ntext",
  "b.md": "# B\n%% category: Tort %%",
  "c.md": "# C\nTort",
})

afterEach(() => vi.restoreAllMocks())

describe("settings", () => {
  it("gives categories from earlier versions an id, without repeats", async () => {
    const { plugin } = await startPlugin({}, {
      categories: [
        { name: "Tort", colour: "red" },
        { name: "Tort", colour: "blue" },
        { id: "tort-2", name: "X", colour: "green" },
      ],
    })
    expect(plugin.settings.categories.map((category: any) => category.id)).toEqual(["tort", "tort-3", "tort-2"])
  })
})

describe("category commands", () => {
  const run = (plugin: any, id: string, editor: Editor) => plugin.commands.get(id).editorCheckCallback(false, editor)

  it("tags, swaps and clears the current section", async () => {
    const { plugin } = await startPlugin({})
    const editor = new Editor("# A\ntext|")
    run(plugin, "tag-section-criminal", editor)
    expect(editor.getValue()).toBe("# A\n%% category: Criminal %%\ntext")
    run(plugin, "add-extra-category-to-revise", editor)
    expect(editor.getValue()).toBe("# A\n%% category: Criminal, To revise %%\ntext")
    run(plugin, "tag-section-tort", editor)
    expect(editor.getValue()).toBe("# A\n%% category: Tort %%\ntext")
    run(plugin, "tag-section-tort", editor)
    expect(editor.getValue()).toBe("# A\ntext")
  })

  it("changes nothing when Obsidian only checks if a command is available", async () => {
    const { plugin } = await startPlugin({})
    const editor = new Editor("# A\ntext|")
    expect(plugin.commands.get("tag-section-tort").editorCheckCallback(true, editor)).toBe(true)
    expect(editor.getValue()).toBe("# A\ntext")
  })

  it("explains when the cursor is not in a section", async () => {
    const { plugin } = await startPlugin({})
    run(plugin, "tag-section-tort", new Editor("text|"))
    expect(notices).toEqual(["Put your cursor in a section under a heading first"])
  })

  it("keeps the same command, and so its hotkey, after a rename", async () => {
    const { plugin } = await startPlugin({})
    await plugin.renameCategory(plugin.settings.categories[1], "Torts")
    expect(plugin.commands.get("tag-section-tort").name).toBe("Tag current section: Torts")
    const editor = new Editor("# A\ntext|")
    run(plugin, "tag-section-tort", editor)
    expect(editor.getValue()).toContain("category: Torts")
  })

  it("adds and removes commands along with categories", async () => {
    const { plugin } = await startPlugin({})
    await plugin.addCategory("Contract")
    expect(plugin.commands.has("tag-section-contract")).toBe(true)
    const command = plugin.commands.get("tag-section-tort")
    await plugin.deleteCategory(plugin.settings.categories[1], { type: "keep" })
    expect(plugin.commands.has("tag-section-tort")).toBe(false)
    expect(plugin.commands.has("add-extra-category-tort")).toBe(false)
    // Older versions of Obsidian cannot remove it, so it has to hide itself
    expect(command.editorCheckCallback(true, new Editor("# A|"))).toBe(false)
  })
})

describe("renaming a category", () => {
  it("updates the notes that use it and leaves the rest alone", async () => {
    const { plugin, notes, written } = await startPlugin(notesUsingTort())
    await plugin.renameCategory(plugin.settings.categories[1], "Torts")
    expect(notes["a.md"]).toBe("# A\n%% category: Torts, Criminal %%\ntext")
    expect(written).toEqual(["a.md", "b.md"])
    expect(plugin.saved.categories[1]).toMatchObject({ id: "tort", name: "Torts" })
    expect(notices).toEqual(["Renamed Tort to Torts and updated 2 notes"])
  })

  it("saves open notes first, so recent typing is kept", async () => {
    const { plugin, notes, leaves } = await startPlugin(notesUsingTort())
    const view = new MarkdownView()
    view.file = new TFile("c.md")
    // The tag has only just been typed, so it is not in the saved note yet
    view.save = async () => {
      // Saving takes a moment, and the rename has to wait for it
      await new Promise((resolve) => setTimeout(resolve, 10))
      notes["c.md"] = "# C\n%% category: Tort %%\njust typed"
    }
    leaves.markdown = [{ view }]
    await plugin.renameCategory(plugin.settings.categories[1], "Torts")
    expect(notes["c.md"]).toBe("# C\n%% category: Torts %%\njust typed")
  })

  it("carries on past a note it cannot change, and says which", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { plugin, notes, locked } = await startPlugin(notesUsingTort())
    locked.add("a.md")
    await plugin.renameCategory(plugin.settings.categories[1], "Torts")
    expect(notes["b.md"]).toBe("# B\n%% category: Torts %%")
    expect(notices[0]).toContain("updated 1 note")
    expect(notices[1]).toContain("a.md")
  })
})

describe("deleting a category", () => {
  it("can keep the tags, without writing to any note", async () => {
    const { plugin, written } = await startPlugin(notesUsingTort())
    await plugin.deleteCategory(plugin.settings.categories[1], { type: "keep" })
    expect(written).toEqual([])
    expect(plugin.saved.categories.map((category: any) => category.name)).toEqual(["Criminal", "To revise"])
  })

  it("can remove the tags", async () => {
    const { plugin, notes } = await startPlugin(notesUsingTort())
    await plugin.deleteCategory(plugin.settings.categories[1], { type: "remove" })
    expect(notes).toEqual({ "a.md": "# A\n%% category: Criminal %%\ntext", "b.md": "# B", "c.md": "# C\nTort" })
  })

  it("can move the tags to another category", async () => {
    const { plugin, notes } = await startPlugin(notesUsingTort())
    const [criminal, tort] = plugin.settings.categories
    await plugin.deleteCategory(tort, { type: "move", target: criminal })
    expect(notes["a.md"]).toBe("# A\n%% category: Criminal %%\ntext")
    expect(notes["b.md"]).toBe("# B\n%% category: Criminal %%")
  })
})
