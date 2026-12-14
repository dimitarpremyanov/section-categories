import { afterEach, describe, expect, it, vi } from "vitest"
import { buildExport, safeFileName } from "../src/export"
import { PANEL_VIEW } from "../src/panel"
import { MarkdownView, TFile, notices } from "./support/obsidian"
import { button, settle, startPlugin } from "./support/vault"

const TAG = "%% category: Criminal %%"

function build(text: string, headingLines: number[], path = "Law/Crime.md") {
  const result = buildExport("intro", [
    { title: "Crime", path, text, headingLines, linkTo: (line) => `[[Crime:${line}]]` },
  ])
  return { ...result, text: result.text.replace("intro\n\n## Crime\n\n", "") }
}

describe("buildExport", () => {
  it("copies a section with a link, and without its marker", () => {
    expect(build(`# Theft\n${TAG}\n\ntext\n\n# Other`, [0]).text).toBe("### Theft\n\n[[Crime:0]]\n\ntext\n")
  })

  it("keeps subheadings below their section, and removes their markers too", () => {
    const text = `## A\n${TAG}\n### B\n%% category: Tort %%\none\n#### C\n##### D\n###### E\ntwo`
    expect(build(text, [0]).text).toBe("### A\n\n[[Crime:0]]\n\n#### B\none\n##### C\n###### D\n###### E\ntwo\n")
  })

  it("does not repeat a section inside one that is already included", () => {
    const { text, count } = build(`# A\n${TAG}\n## B\n${TAG}\ntext\n# C\n${TAG}`, [0, 2, 5])
    expect(text.match(/B/g)).toHaveLength(1)
    expect(text).toContain("### C")
    expect(count).toBe(3)
  })

  it("leaves code blocks as they are", () => {
    const code = `\`\`\`\n# not a heading\n${TAG}\n\`\`\``
    expect(build(`# A\n${TAG}\n${code}`, [0]).text).toContain(code)
  })

  it("handles Windows line endings", () => {
    expect(build(`# A\r\n${TAG}\r\ntext\r\n`, [0]).text).toBe("### A\n\n[[Crime:0]]\n\ntext\n")
  })

  it("points links within the note back to the original", () => {
    const links = "[[#Mens rea]] [[#^b1|this]] ![[#Part]] [here](#Mens%20rea) [[Other#X]] [site](https://a.b/#c)"
    expect(build(`# A\n${TAG}\n${links}`, [0], "Law/My notes.md").text).toContain(
      "[[Law/My notes#Mens rea|Mens rea]] [[Law/My notes#^b1|this]] ![[Law/My notes#Part]] " +
        "[here](Law/My%20notes.md#Mens%20rea) [[Other#X]] [site](https://a.b/#c)"
    )
  })
})

describe("safeFileName", () => {
  it("replaces what file names and links cannot contain", () => {
    expect(safeFileName("Crime/Tort: [A#1]?")).toBe("Crime-Tort- -A-1-")
    expect(safeFileName("..hidden. ")).toBe("hidden")
    expect(safeFileName("...")).toBe("Category")
    expect(safeFileName("Право 101")).toBe("Право 101")
  })
})

describe("exporting from the panel", () => {
  async function open() {
    const started = await startPlugin({
      "Crime.md": `# Theft\n%% category: Criminal, To revise %%\nstealing\n# Robbery\n${TAG}\nforce`,
      "Other.md": `# Assault\n${TAG}\nfear`,
    })
    const opened: string[] = []
    Object.assign(started.app.workspace, { getLeaf: () => ({ openFile: async (file: TFile) => opened.push(file.path) }) })
    const panel = started.plugin.views.get(PANEL_VIEW)({ app: started.app })
    started.leaves[PANEL_VIEW] = [{ view: panel }]
    panel.render()
    const el: HTMLElement = panel.contentEl
    const exportNow = async () => {
      button(el, "Export to note")!.click()
      await settle()
    }
    return { ...started, el, opened, exportNow }
  }

  afterEach(() => vi.restoreAllMocks())

  it("makes a note from every section in the category and opens it", async () => {
    const { notes, plugin, opened, exportNow } = await open()
    await exportNow()
    const text = notes["Criminal sections.md"]
    expect(text).toMatch(/^3 sections tagged Criminal, exported on \d{4}-\d{2}-\d{2}\./)
    expect(text).toContain("## Crime\n\n### Theft\n\n[[Crime#Theft|Open original]]\n\nstealing\n\n### Robbery")
    expect(text).toContain("## Other\n\n### Assault")
    expect(opened).toEqual(["Criminal sections.md"])
    expect(notices).toEqual(["Exported 3 sections to Criminal sections"])
    // The copies are not counted as tagged sections
    expect(plugin.index.count("Criminal")).toBe(3)
  })

  it("never replaces an earlier export", async () => {
    const { notes, exportNow } = await open()
    notes["criminal sections.md"] = "mine"
    await exportNow()
    await exportNow()
    expect(notes["criminal sections.md"]).toBe("mine")
    expect(Object.keys(notes)).toEqual(expect.arrayContaining(["Criminal sections 2.md", "Criminal sections 3.md"]))
  })

  it("exports only what the panel lists, and says what the filters were", async () => {
    const { notes, el, exportNow } = await open()
    const input = el.querySelector("input")!
    input.value = "theft"
    input.dispatchEvent(new Event("input"))
    button(el.querySelector<HTMLElement>(".sc-panel-also")!, "To revise")!.click()
    await exportNow()
    const text = notes["Criminal sections.md"]
    expect(text).toContain('1 section tagged Criminal and To revise, matching "theft", exported on')
    expect(text).not.toContain("Robbery")
  })

  it("has no export button when nothing matches", async () => {
    const { el } = await open()
    const input = el.querySelector("input")!
    input.value = "nothing like this"
    input.dispatchEvent(new Event("input"))
    expect(button(el, "Export to note")).toBeUndefined()
  })

  it("includes typing that was not saved yet", async () => {
    const { notes, leaves, exportNow } = await open()
    const view = new MarkdownView()
    view.file = new TFile("Other.md")
    view.save = async () => void (notes["Other.md"] = `new line\n# Assault\n${TAG}\njust typed`)
    leaves.markdown = [{ view }]
    await exportNow()
    expect(notes["Criminal sections.md"]).toContain("just typed")
  })

  it("says so if the note cannot be made", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { app, exportNow } = await open()
    app.vault.create = async () => {
      throw new Error("No space left")
    }
    await exportNow()
    expect(notices).toEqual(["The Criminal sections could not be exported"])
  })
})
