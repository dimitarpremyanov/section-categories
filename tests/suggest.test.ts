import { describe, expect, it } from "vitest"
import { parseMarker } from "../src/sections"
import { completeName, suggestionsFor, typedName } from "../src/suggest"
import { startPlugin } from "./support/vault"

const categories = ["Criminal", "Tort", "To revise", "History"].map((name) => ({ id: name, name, colour: "red" }))

// "|" marks the cursor
function at(text: string) {
  const line = text.replace("|", "")
  const typed = typedName(line, text.indexOf("|"))
  return {
    typed,
    names: typed && suggestionsFor(typed, categories).map((category) => category.name),
    complete: (name: string) => completeName(line, typed!, name),
  }
}

describe("suggestions", () => {
  it("lists everything, then narrows down while typing", () => {
    expect(at("%% category:|").names).toEqual(["Criminal", "Tort", "To revise", "History"])
    expect(at("%% category: |").names).toHaveLength(4)
    expect(at("%% category: TO|").names).toEqual(["Tort", "To revise", "History"])
    expect(at("%%CATEGORY: rev|").names).toEqual(["To revise"])
    expect(at("%% category: xyz|").names).toEqual([])
  })

  it("leaves out categories the section already has", () => {
    expect(at("%% category: tort, t|").names).toEqual(["To revise", "History"])
    expect(at("%% category: t|, To revise %%").names).toEqual(["Tort", "History"])
  })

  it("stops once a finished marker has a full name", () => {
    expect(at("%% category: Tort| %%").names).toEqual([])
    expect(at("%% category: Tort|").names).toEqual(["Tort"])
  })

  it("ignores everything outside the names", () => {
    for (const text of ["%% cat|", "|%% category: ", "%% cate|gory: ", "%% category: Tort %%|", "text|", "category: |"]) {
      expect(at(text).typed, text).toBeNull()
    }
  })
})

describe("choosing a suggestion", () => {
  it.each([
    ["%% category: Cri|", "Criminal", "%% category: Criminal %%"],
    ["%% category:|", "Criminal", "%% category: Criminal %%"],
    ["%% category: Cri|%%", "Criminal", "%% category: Criminal %%"],
    ["%% category: | %%", "Criminal", "%% category: Criminal %%"],
    ["%% category: Tort,|", "Criminal", "%% category: Tort, Criminal %%"],
    ["%% category: Tort, c| %%", "Criminal", "%% category: Tort, Criminal %%"],
    ["%% category: C|rimnal, Tort %%", "Criminal", "%% category: Criminal, Tort %%"],
    ["%% category: to|, Tort", "To revise", "%% category: To revise, Tort %%"],
    ["  %% category: to re|", "To revise", "  %% category: To revise %%"],
  ])("%s with %s", (text, name, expected) => {
    const completed = at(text).complete(name)
    expect(completed).toBe(expected)
    expect(parseMarker(completed)).toContain(name)
  })
})

describe("in the editor", () => {
  async function open(text: string) {
    const { plugin } = await startPlugin({})
    const before = text.slice(0, text.indexOf("|")).split("\n")
    const cursor = { line: before.length - 1, ch: before[before.length - 1].length }
    const lines = text.replace("|", "").split("\n")
    const editor = {
      getValue: () => lines.join("\n"),
      getLine: (line: number) => lines[line],
      replaceRange: (added: string, from: any, to: any) => {
        lines[from.line] = lines[from.line].slice(0, from.ch) + added + lines[from.line].slice(to.ch)
      },
      setCursor: (position: any) => Object.assign(cursor, position),
    }
    const suggest = plugin.suggest
    const trigger = suggest.onTrigger({ ...cursor }, editor, null)
    if (trigger) suggest.context = { ...trigger, editor, file: null }
    return { plugin, suggest, trigger, cursor, lines }
  }

  it("only suggests directly under a heading", async () => {
    expect((await open("# A\n%% category: |")).trigger).not.toBeNull()
    for (const text of ["%% category: |", "# A\n\n%% category: |", "```\n# A\n%% category: |\n```"]) {
      expect((await open(text)).trigger, text).toBeNull()
    }
  })

  it("puts the cursor after the marker, ready for Enter", async () => {
    const { plugin, suggest, lines, cursor } = await open("# A\n%% category: Cr|\ntext")
    const [criminal] = suggest.getSuggestions(suggest.context)
    expect(criminal).toBe(plugin.settings.categories[0])
    suggest.selectSuggestion(criminal)
    expect(lines).toEqual(["# A", "%% category: Criminal %%", "text"])
    expect(cursor).toEqual({ line: 1, ch: lines[1].length })
  })

  it("uses the current categories after they change", async () => {
    const { plugin, suggest } = await open("# A\n%% category: con|")
    expect(suggest.getSuggestions(suggest.context)).toEqual([])
    await plugin.addCategory("Contract")
    expect(suggest.getSuggestions(suggest.context)).toHaveLength(1)
  })
})
